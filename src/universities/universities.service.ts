import sharp from 'sharp';
import { BadRequestException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { SwrCache } from '../common/swr-cache.js';
import { sniffFile } from '../common/files.js';
import { ProgramsService } from '../programs/programs.service.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import type { ListUniversitiesQuery } from './universities.schemas.js';

type Row = Record<string, unknown>;

// Light columns for the cards; the long HTML texts are only sent by the detail endpoint.
const CARD_COLUMNS = 'univ_key,institution_name,official_site,nation_name,municipality_name,logo_path,logo_updated_at';
const LOGO_BUCKET = 'university-logos';
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

/** Hide the storage path; tell the page whether a logo exists and a version number for cache busting. */
function withLogoFlags<T extends Row>(row: T) {
  const { logo_path, logo_updated_at, ...rest } = row as Row & { logo_path?: string | null; logo_updated_at?: string | null };
  return { ...rest, has_logo: !!logo_path, logo_v: logo_updated_at ? new Date(logo_updated_at).getTime() : null };
}

@Injectable()
export class UniversitiesService implements OnModuleInit {
  constructor(private readonly supabase: SupabaseService, private readonly programs: ProgramsService) {}

  private readonly infoCache = new SwrCache<Map<number, { count: number; name: string | null }>>(5 * 60_000, 1);
  private readonly listCache = new SwrCache<unknown>(60_000, 200);

  /** Warm the slow program counts and the small logo copies at start-up (in the background). */
  onModuleInit() {
    void this.programInfo().catch(() => undefined);
    void this.warmLogos().catch(() => undefined);
  }

  private async warmLogos() {
    const { data } = await this.supabase.admin.from('universities').select('univ_key').not('logo_path', 'is', null).overrideTypes<{ univ_key: number }[]>();
    for (const u of data ?? []) {
      for (const w of [128, 256, 480]) await this.getLogoSized(u.univ_key, w).catch(() => undefined);
    }
  }

  /** univ_key -> number of programs and the (usually Persian) name used in the programs data. Cached 5 minutes. */
  private programInfo() {
    return this.infoCache.get('info', () => this.loadProgramInfo());
  }

  private async loadProgramInfo(): Promise<Map<number, { count: number; name: string | null }>> {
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
    return map;
  }

  list(query: ListUniversitiesQuery) {
    return this.listCache.get(`list:${JSON.stringify(query)}`, () => this.loadList(query)) as ReturnType<UniversitiesService['loadList']>;
  }

  private async loadList(query: ListUniversitiesQuery) {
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
        ...withLogoFlags(u),
        name_fa: info.get(u.univ_key as number)?.name ?? null,
        programs_count: info.get(u.univ_key as number)?.count ?? 0,
      })),
    };
  }

  /** Cities and countries that exist in the table, with counts, for the filter boxes. */
  filters() {
    return this.listCache.get('filters', () => this.loadFilters()) as ReturnType<UniversitiesService['loadFilters']>;
  }

  private async loadFilters() {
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
    return { ...withLogoFlags(data), name_fa: info?.name ?? null, programs_count: info?.count ?? 0 };
  }

  /** The logo picture (bytes + type), read from the private bucket. */
  private readonly logoRows = new SwrCache<{ path: string; at: string } | null>(30_000, 200);
  private readonly logoVariants = new Map<string, Buffer>();

  /**
   * The logo picture (bytes + type). With `width`, a small WebP copy is made (kept in memory), so pages that
   * show a logo 100 px wide do not download the 500 px original. The stored original is never changed.
   */
  async getLogoSized(univKey: number, width?: number): Promise<{ buffer: Buffer; mime: string }> {
    if (!width) return this.getLogo(univKey);
    const row = await this.logoRows.get(String(univKey), async () => {
      const { data, error } = await this.supabase.admin.from('universities').select('logo_path,logo_updated_at').eq('univ_key', univKey).maybeSingle();
      if (error) throw new Error(`Could not load the university: ${error.message}`);
      return data?.logo_path ? { path: data.logo_path, at: String(data.logo_updated_at) } : null;
    });
    if (!row) throw new NotFoundException('This university has no logo');
    const key = `${row.path}|${row.at}|${width}`;
    let out = this.logoVariants.get(key);
    if (!out) {
      const { buffer } = await this.getLogo(univKey);
      out = await sharp(buffer).resize({ width, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      if (this.logoVariants.size >= 400) this.logoVariants.delete(this.logoVariants.keys().next().value as string);
      this.logoVariants.set(key, out);
    }
    return { buffer: out, mime: 'image/webp' };
  }

  async getLogo(univKey: number): Promise<{ buffer: Buffer; mime: string }> {
    const { data, error } = await this.supabase.admin
      .from('universities').select('logo_path').eq('univ_key', univKey).maybeSingle();
    if (error) throw new Error(`Could not load the university: ${error.message}`);
    if (!data?.logo_path) throw new NotFoundException('This university has no logo');
    const file = await this.supabase.admin.storage.from(LOGO_BUCKET).download(data.logo_path);
    if (file.error || !file.data) throw new NotFoundException('The logo file is missing from storage');
    const ext = data.logo_path.split('.').pop() ?? 'png';
    return { buffer: Buffer.from(await file.data.arrayBuffer()), mime: MIME[ext] ?? 'image/png' };
  }

  /** Admin: set or replace the logo. Only PNG, JPG and WEBP (checked by content, not by name). */
  async setLogo(univKey: number, file: Buffer) {
    const kind = sniffFile(file);
    if (!kind || kind.ext === 'pdf') throw new BadRequestException('Only PNG, JPG or WEBP images are accepted');
    const { data: uni, error } = await this.supabase.admin
      .from('universities').select('univ_key,logo_path').eq('univ_key', univKey).maybeSingle();
    if (error) throw new Error(`Could not load the university: ${error.message}`);
    if (!uni) throw new NotFoundException('University not found');
    const path = `${univKey}.${kind.ext}`;
    const up = await this.supabase.admin.storage.from(LOGO_BUCKET).upload(path, file, { contentType: kind.mime, upsert: true });
    if (up.error) throw new Error(`Upload failed: ${up.error.message}`);
    if (uni.logo_path && uni.logo_path !== path) await this.supabase.admin.storage.from(LOGO_BUCKET).remove([uni.logo_path]);
    const now = new Date().toISOString();
    const { error: e2 } = await this.supabase.admin
      .from('universities').update({ logo_path: path, logo_updated_at: now }).eq('univ_key', univKey);
    if (e2) throw new Error(`Could not save the logo: ${e2.message}`);
    this.listCache.clear();
    this.logoRows.clear();
    this.programs.invalidateLogos();
    return { univ_key: univKey, has_logo: true, logo_v: new Date(now).getTime() };
  }

  async removeLogo(univKey: number) {
    const { data, error } = await this.supabase.admin
      .from('universities').select('logo_path').eq('univ_key', univKey).maybeSingle();
    if (error) throw new Error(`Could not load the university: ${error.message}`);
    if (!data) throw new NotFoundException('University not found');
    if (data.logo_path) await this.supabase.admin.storage.from(LOGO_BUCKET).remove([data.logo_path]);
    const { error: e2 } = await this.supabase.admin
      .from('universities').update({ logo_path: null, logo_updated_at: null }).eq('univ_key', univKey);
    if (e2) throw new Error(`Could not remove the logo: ${e2.message}`);
    this.listCache.clear();
    this.logoRows.clear();
    this.programs.invalidateLogos();
    return { univ_key: univKey, has_logo: false, logo_v: null };
  }
}
