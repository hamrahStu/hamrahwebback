import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service.js';
import type { ListUniversitiesQuery } from './universities.schemas.js';

type Row = Record<string, unknown>;

// Light columns for the cards; the long HTML texts are only sent by the detail endpoint.
const CARD_COLUMNS = 'univ_key,institution_name,official_site,nation_name,municipality_name';

@Injectable()
export class UniversitiesService {
  constructor(private readonly supabase: SupabaseService) {}

  private info: { at: number; value: Map<number, { count: number; name: string | null }> } | null = null;

  /** univ_key -> number of programs and the (usually Persian) name used in the programs data. Cached 5 minutes. */
  private async programInfo(): Promise<Map<number, { count: number; name: string | null }>> {
    if (this.info && Date.now() - this.info.at < 5 * 60_000) return this.info.value;
    const map = new Map<number, { count: number; name: string | null }>();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await this.supabase.admin
        .from('programs')
        .select('institution_id,institution')
        .order('program_id')
        .range(from, from + 999);
      if (error) throw new Error(`Could not read programs: ${error.message}`);
      for (const r of data) {
        if (r.institution_id == null) continue;
        const cur = map.get(r.institution_id) ?? { count: 0, name: r.institution };
        cur.count++;
        map.set(r.institution_id, cur);
      }
      if (data.length < 1000) break;
    }
    this.info = { at: Date.now(), value: map };
    return map;
  }

  async list(query: ListUniversitiesQuery) {
    let q = this.supabase.admin.from('universities').select(CARD_COLUMNS, { count: 'exact' });
    if (query.q) q = q.ilike('institution_name', `%${query.q.replace(/[%_]/g, (c) => `\\${c}`)}%`);
    if (query.city) q = q.eq('municipality_name', query.city);
    if (query.country) q = q.eq('nation_name', query.country);
    const from = (query.page - 1) * query.limit;
    const { data, count, error } = await q.order('institution_name').range(from, from + query.limit - 1);
    if (error) throw new Error(`Could not list universities: ${error.message}`);
    const info = await this.programInfo();
    return {
      total: count ?? 0,
      page: query.page,
      limit: query.limit,
      data: (data as Row[]).map((u) => ({
        ...u,
        name_fa: info.get(u.univ_key as number)?.name ?? null,
        programs_count: info.get(u.univ_key as number)?.count ?? 0,
      })),
    };
  }

  /** Cities and countries that exist in the table, with counts, for the filter boxes. */
  async filters() {
    const { data, error } = await this.supabase.admin.from('universities').select('municipality_name,nation_name');
    if (error) throw new Error(`Could not read universities: ${error.message}`);
    const count = (key: 'municipality_name' | 'nation_name') => {
      const m = new Map<string, number>();
      for (const r of data) if (r[key]) m.set(r[key], (m.get(r[key]) ?? 0) + 1);
      return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([value, n]) => ({ value, count: n }));
    };
    return { cities: count('municipality_name'), countries: count('nation_name'), total: data.length };
  }

  async get(univKey: number) {
    const { data, error } = await this.supabase.admin
      .from('universities').select('*').eq('univ_key', univKey).maybeSingle();
    if (error) throw new Error(`Could not load the university: ${error.message}`);
    if (!data) throw new NotFoundException('University not found');
    const info = (await this.programInfo()).get(univKey);
    return { ...data, name_fa: info?.name ?? null, programs_count: info?.count ?? 0 };
  }
}
