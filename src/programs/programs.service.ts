import { Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { SwrCache } from '../common/swr-cache.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import type { ListProgramsQuery } from './programs.schemas.js';

interface CatalogRow {
  institution_id: number | null;
  institution: string | null;
  title: string | null;
  official_website: string | null;
  country: string | null;
  city: string | null;
  academic_unit: string | null;
  currency_code: string | null;
  campus_name: string | null;
  qualification: string | null;
  instruction_language: string | null;
  study_period: string | null;
  pricing: Record<string, unknown>[] | null;
}

export interface University {
  institutionId: number;
  name: string | null;
  website: string | null;
  country: string | null;
  city: string | null;
  campuses: string[];
  programCount: number;
}

interface Catalog {
  universities: University[];
  filters: {
    qualifications: string[];
    /** Every distinct program name (for the program-name combobox). */
    titles: string[];
    languages: string[];
    /** Language names found inside the values, e.g. "English" (matches mixed/partial too). */
    languageGroups: string[];
    cities: string[];
    countries: string[];
    faculties: string[];
    currencies: string[];
    studyPeriods: string[];
    terms: string[];
    availabilities: string[];
    /** Number of programs per value, per list above. */
    counts: Record<'titles' | 'qualifications' | 'languages' | 'languageGroups' | 'cities' | 'countries' | 'faculties' | 'currencies' | 'studyPeriods' | 'terms' | 'availabilities', Record<string, number>>;
    /** Lowest / highest yearly price (USD) found in the data, for a price slider. */
    tuitionRange: { min: number; max: number } | null;
  };
}

const CACHE_MS = 5 * 60_000;

@Injectable()
export class ProgramsService implements OnModuleInit {
  // The catalog (universities + filter options) scans the whole table, so it is kept for 5 minutes and
  // refreshed in the background. Lists and live filter counts are kept for a minute per query.
  private readonly catalogCache = new SwrCache<Catalog>(CACHE_MS, 1);
  private readonly listCache = new SwrCache<unknown>(60_000, 400);
  private readonly idsCache = new SwrCache<number[]>(3_600_000, 1);
  /** university id -> logo version (time of the last logo change), so program cards ask for the right picture */
  private readonly logoVersions = new SwrCache<Map<number, number>>(30_000, 1);

  constructor(private readonly supabase: SupabaseService) {}

  /** Warm the slow catalog at start-up, so the first visitor does not pay for it. */
  onModuleInit() {
    void this.getCatalog().catch(() => undefined);
  }

  private loadLogoVersions(): Promise<Map<number, number>> {
    return this.logoVersions.get('all', async () => {
      const { data, error } = await this.supabase.admin.from('universities').select('univ_key,logo_path,logo_updated_at').not('logo_path', 'is', null);
      if (error) throw new Error(`Logo versions query failed: ${error.message}`);
      return new Map((data ?? []).map((r) => [r.univ_key as number, new Date(r.logo_updated_at as string).getTime()]));
    });
  }

  /** A logo was uploaded or removed: forget the cached program lists and logo versions (the catalog is unaffected). */
  invalidateLogos() {
    this.listCache.clear();
    this.logoVersions.clear();
  }

  invalidateCache() {
    this.logoVersions.clear();
    this.catalogCache.clear();
    this.listCache.clear();
    this.idsCache.clear();
    void this.getCatalog().catch(() => undefined);
  }

  /** Every program id, for the website's sitemap.xml (kept one hour; emptied on a programs import). */
  sitemapIds(): Promise<number[]> {
    return this.idsCache.get('all', async () => {
      const ids: number[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await this.supabase.admin.from('programs').select('program_id').order('program_id').range(from, from + 999).overrideTypes<{ program_id: number }[]>();
        if (error) throw new Error(`Sitemap query failed: ${error.message}`);
        ids.push(...data.map((r) => r.program_id));
        if (data.length < 1000) break;
      }
      return ids;
    });
  }

  list(query: ListProgramsQuery) {
    return this.listCache.get(`list:${JSON.stringify(query)}`, () => this.loadList(query)) as ReturnType<ProgramsService['loadList']>;
  }

  private async loadList(query: ListProgramsQuery) {
    const { page, limit } = query;
    const from = (page - 1) * limit;
    // Filtering happens in the database function search_programs (see the program_search migration).
    const { data, count, error } = await this.supabase.admin
      .rpc(
        'search_programs',
        this.searchArgs(query),
        { count: 'exact' },
      )
      .order('institution')
      .order('title')
      .order('program_id')
      .range(from, from + limit - 1);
    if (error) throw new Error(`Programs query failed: ${error.message}`);
    const versions = await this.loadLogoVersions().catch(() => new Map<number, number>());
    const rows = (data as { institution_id: number | null }[]).map((r) => ({ ...r, logo_v: (r.institution_id !== null ? versions.get(r.institution_id) : undefined) ?? null }));
    return { data: rows, page, limit, total: count ?? 0 };
  }

  /** For each filter box: how many programs every value would give with the OTHER boxes' choices applied. */
  facets(query: ListProgramsQuery) {
    const { page: _p, limit: _l, ...filters } = query;
    return this.listCache.get(`facets:${JSON.stringify(filters)}`, () => this.loadFacets(query)) as ReturnType<ProgramsService['loadFacets']>;
  }

  private async loadFacets(query: ListProgramsQuery) {
    const groups = (await this.getCatalog()).filters.languageGroups;
    const { data, error } = await this.supabase.admin.rpc('program_facets', { ...this.searchArgs(query), p_groups: groups });
    if (error) throw new Error(`Facet query failed: ${error.message}`);
    return data as Record<string, Record<string, number>>;
  }

  private searchArgs(query: ListProgramsQuery) {
    return {
          p_q: query.q ?? null,
          p_university: query.university ?? null,
          p_institution_id: query.institutionId ?? null,
          p_city: query.city ?? null,
          p_country: query.country ?? null,
          p_faculty: query.faculty ?? null,
          p_currency: query.currency ?? null,
          p_campus: query.campus ?? null,
          p_qualification: query.qualification ?? null,
          p_language: query.language ?? null,
          p_language_group: query.languageGroup ?? null,
          p_study_period: query.studyPeriod ?? null,
          p_term: query.term ?? null,
          p_availability: query.availability ?? null,
          p_min_tuition: query.minTuition ?? null,
      p_max_tuition: query.maxTuition ?? null,
    };
  }

  async get(programId: number) {
    const { data, error } = await this.supabase.admin
      .from('programs')
      .select('*')
      .eq('program_id', programId)
      .maybeSingle();
    if (error) throw new Error(`Programs query failed: ${error.message}`);
    if (!data) throw new NotFoundException('Program not found');
    const versions = await this.loadLogoVersions().catch(() => new Map<number, number>());
    return { ...data, logo_v: (data.institution_id !== null ? versions.get(data.institution_id) : undefined) ?? null };
  }

  async universities() {
    return (await this.getCatalog()).universities;
  }

  async filters() {
    return (await this.getCatalog()).filters;
  }

  /** Universities and filter options are derived from the programs table (cached 5 min). */
  private getCatalog(): Promise<Catalog> {
    return this.catalogCache.get('catalog', () => this.buildCatalog());
  }

  private async buildCatalog(): Promise<Catalog> {

    const rows: CatalogRow[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await this.supabase.admin
        .from('programs')
        .select(
          'institution_id,institution,title,official_website,country,city,academic_unit,currency_code,campus_name,qualification,instruction_language,study_period,pricing',
        )
        .order('program_id')
        .range(from, from + 999)
        .overrideTypes<CatalogRow[]>();
      if (error) throw new Error(`Catalog query failed: ${error.message}`);
      rows.push(...data);
      if (data.length < 1000) break;
    }

    const unis = new Map<number, University & { campusSet: Set<string> }>();
    const cnt = {
      titles: new Map<string, number>(), qualifications: new Map<string, number>(), languages: new Map<string, number>(),
      languageGroups: new Map<string, number>(), cities: new Map<string, number>(),
      countries: new Map<string, number>(), faculties: new Map<string, number>(), currencies: new Map<string, number>(),
      studyPeriods: new Map<string, number>(), terms: new Map<string, number>(),
      availabilities: new Map<string, number>(),
    };
    const bump = (m: Map<string, number>, v: string | null | undefined) => {
      if (v) m.set(v, (m.get(v) ?? 0) + 1);
    };
    let minPrice = Infinity;
    let maxPrice = -Infinity;

    for (const r of rows) {
      bump(cnt.titles, r.title);
      bump(cnt.qualifications, r.qualification);
      bump(cnt.languages, r.instruction_language);
      // "English / Turkish" and "30% English" both belong to the "English" group.
      for (const g of new Set(r.instruction_language?.match(/\p{L}{3,}/gu) ?? [])) bump(cnt.languageGroups, g);
      bump(cnt.cities, r.city);
      bump(cnt.countries, r.country);
      bump(cnt.faculties, r.academic_unit);
      bump(cnt.currencies, r.currency_code);
      bump(cnt.studyPeriods, r.study_period);
      const terms = new Set<string>();
      const avail = new Set<string>();
      for (const p of r.pricing ?? []) {
        if (typeof p.academicTerm === 'string') terms.add(p.academicTerm);
        if (typeof p.availability === 'string') avail.add(p.availability);
        const price = Number(Number(p.discountedTuition) > 0 ? p.discountedTuition : p.standardTuition);
        if (Number.isFinite(price) && price > 0) {
          minPrice = Math.min(minPrice, price);
          maxPrice = Math.max(maxPrice, price);
        }
      }
      terms.forEach((t) => bump(cnt.terms, t));
      avail.forEach((a) => bump(cnt.availabilities, a));

      if (r.institution_id === null) continue;
      let u = unis.get(r.institution_id);
      if (!u) {
        u = {
          institutionId: r.institution_id,
          name: r.institution,
          website: null,
          country: r.country,
          city: r.city,
          campuses: [],
          programCount: 0,
          campusSet: new Set(),
        };
        unis.set(r.institution_id, u);
      }
      u.programCount++;
      if (!u.website && r.official_website) u.website = r.official_website; // first non-empty value
      if (r.campus_name) u.campusSet.add(r.campus_name);
    }

    const sorted = (s: Set<string>) => [...s].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const keys = (m: Map<string, number>) => sorted(new Set(m.keys()));
    const obj = (m: Map<string, number>) => Object.fromEntries(keys(m).map((k) => [k, m.get(k)!]));
    const value: Catalog = {
      universities: [...unis.values()]
        .map(({ campusSet, ...u }) => ({ ...u, campuses: sorted(campusSet) }))
        .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')),
      filters: {
        titles: keys(cnt.titles),
        qualifications: keys(cnt.qualifications),
        languages: keys(cnt.languages),
        languageGroups: keys(cnt.languageGroups),
        cities: keys(cnt.cities),
        countries: keys(cnt.countries),
        faculties: keys(cnt.faculties),
        currencies: keys(cnt.currencies),
        studyPeriods: keys(cnt.studyPeriods),
        terms: keys(cnt.terms),
        availabilities: keys(cnt.availabilities),
        counts: {
          titles: obj(cnt.titles), qualifications: obj(cnt.qualifications), languages: obj(cnt.languages),
          languageGroups: obj(cnt.languageGroups), cities: obj(cnt.cities),
          countries: obj(cnt.countries), faculties: obj(cnt.faculties), currencies: obj(cnt.currencies),
          studyPeriods: obj(cnt.studyPeriods), terms: obj(cnt.terms), availabilities: obj(cnt.availabilities),
        },
        tuitionRange: Number.isFinite(minPrice) ? { min: minPrice, max: maxPrice } : null,
      },
    };
    return value;
  }
}
