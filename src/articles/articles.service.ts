import sharp from 'sharp';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { SwrCache } from '../common/swr-cache.js';
import { sniffFile } from '../common/files.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import { cleanArticleHtml, isBlankHtml, readingMinutes, slugify } from './articles.html.js';
import type {
  AdminListArticlesQuery, CategoryDto, CreateArticleDto, ListArticlesQuery, UpdateArticleDto, UpdateCategoryDto,
} from './articles.schemas.js';

type Row = Record<string, unknown>;

const COVER_BUCKET = 'article-covers';
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
// Light columns for cards and tables; the body ("content") is only sent by the detail endpoints.
const CARD = 'id,slug,title,summary,status,published_at,updated_at,reading_minutes,cover_path,cover_updated_at,category:article_categories(slug,name)';

/** Hide the storage path; tell the page whether a cover exists and a version number for cache busting. */
function withCoverFlags<T extends Row>(row: T) {
  const { cover_path, cover_updated_at, ...rest } = row as Row & { cover_path?: string | null; cover_updated_at?: string | null };
  return { ...rest, has_cover: !!cover_path, cover_v: cover_updated_at ? new Date(cover_updated_at).getTime() : null };
}

@Injectable()
export class ArticlesService {
  constructor(private readonly supabase: SupabaseService) {}

  private readonly cache = new SwrCache<unknown>(60_000, 300);
  private readonly coverVariants = new Map<string, Buffer>();

  private cached<T>(key: string, load: () => Promise<T>) {
    return this.cache.get(key, load) as Promise<T>;
  }

  // ------------------------------------------------------------------ public

  list(query: ListArticlesQuery) {
    return this.cached(`list:${JSON.stringify(query)}`, () => this.loadList(query));
  }

  private async loadList(query: ListArticlesQuery) {
    let q = this.supabase.admin.from('articles').select(CARD, { count: 'exact' })
      .eq('status', 'published').lte('published_at', new Date().toISOString());
    if (query.category) {
      const { data: cat } = await this.supabase.admin.from('article_categories').select('id').eq('slug', query.category).maybeSingle();
      if (!cat) return { total: 0, page: query.page, limit: query.limit, data: [] };
      q = q.eq('category_id', cat.id);
    }
    if (query.q) {
      const term = query.q.replace(/[%_,()\\]/g, ' ').trim();
      if (term) q = q.or(`title.ilike.%${term}%,summary.ilike.%${term}%`);
    }
    const from = (query.page - 1) * query.limit;
    const { data, count, error } = await q.order('published_at', { ascending: false }).range(from, from + query.limit - 1);
    if (error) throw new Error(`Could not list articles: ${error.message}`);
    return { total: count ?? 0, page: query.page, limit: query.limit, data: (data as unknown as Row[]).map(withCoverFlags) };
  }

  /** Categories that have at least one published article, with counts (for the filter chips). */
  categories() {
    return this.cached('categories', async () => {
      const [cats, arts] = await Promise.all([
        this.supabase.admin.from('article_categories').select('id,slug,name,sort_order').order('sort_order').order('name'),
        this.supabase.admin.from('articles').select('category_id').eq('status', 'published').lte('published_at', new Date().toISOString()),
      ]);
      if (cats.error) throw new Error(`Could not read categories: ${cats.error.message}`);
      if (arts.error) throw new Error(`Could not read articles: ${arts.error.message}`);
      const count = new Map<string, number>();
      for (const a of arts.data) if (a.category_id) count.set(a.category_id, (count.get(a.category_id) ?? 0) + 1);
      return { data: cats.data.map((c) => ({ slug: c.slug, name: c.name, count: count.get(c.id) ?? 0 })).filter((c) => c.count > 0) };
    });
  }

  /** Every published slug with its last change, for the sitemap. */
  sitemap() {
    return this.cached('sitemap', async () => {
      const { data, error } = await this.supabase.admin.from('articles').select('slug,updated_at')
        .eq('status', 'published').lte('published_at', new Date().toISOString()).order('published_at', { ascending: false }).limit(2000);
      if (error) throw new Error(`Could not read articles: ${error.message}`);
      return { items: data };
    });
  }

  get(slug: string) {
    return this.cached(`get:${slug}`, () => this.loadOne(slug));
  }

  private async loadOne(slug: string) {
    const { data, error } = await this.supabase.admin.from('articles')
      .select(`${CARD},content,category_id`).eq('slug', slug).eq('status', 'published').lte('published_at', new Date().toISOString()).maybeSingle();
    if (error) throw new Error(`Could not load the article: ${error.message}`);
    if (!data) throw new NotFoundException('Article not found');
    const art = data as unknown as Row;
    // 3 more to read: same category first, then the newest
    const { data: others } = await this.supabase.admin.from('articles').select(`${CARD},category_id`)
      .eq('status', 'published').lte('published_at', new Date().toISOString())
      .neq('id', art.id as string).order('published_at', { ascending: false }).limit(12);
    const pool = (others as unknown as Row[] | null) ?? [];
    const same = pool.filter((r) => art.category_id && r.category_id === art.category_id);
    const related = [...same, ...pool.filter((r) => !same.includes(r))].slice(0, 3);
    const strip = ({ category_id: _c, ...r }: Row) => withCoverFlags(r);
    return { ...strip(art), related: related.map(strip) };
  }

  /** The cover picture (bytes + type). With `width`, a smaller WebP copy is made and kept in memory. */
  async getCover(id: string, width?: number): Promise<{ buffer: Buffer; mime: string }> {
    const { data, error } = await this.supabase.admin.from('articles').select('cover_path,cover_updated_at').eq('id', id).maybeSingle();
    if (error) throw new Error(`Could not load the article: ${error.message}`);
    if (!data?.cover_path) throw new NotFoundException('This article has no cover');
    const key = `${data.cover_path}|${data.cover_updated_at}|${width ?? 0}`;
    const hit = width ? this.coverVariants.get(key) : undefined;
    if (hit) return { buffer: hit, mime: 'image/webp' };
    const file = await this.supabase.admin.storage.from(COVER_BUCKET).download(data.cover_path);
    if (file.error || !file.data) throw new NotFoundException('The cover file is missing from storage');
    const original = Buffer.from(await file.data.arrayBuffer());
    if (!width) return { buffer: original, mime: MIME[data.cover_path.split('.').pop() ?? 'png'] ?? 'image/png' };
    const out = await sharp(original).resize({ width, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    if (this.coverVariants.size >= 200) this.coverVariants.delete(this.coverVariants.keys().next().value as string);
    this.coverVariants.set(key, out);
    return { buffer: out, mime: 'image/webp' };
  }

  // ------------------------------------------------------------------ admin: articles

  async adminList(query: AdminListArticlesQuery) {
    let q = this.supabase.admin.from('articles').select(CARD, { count: 'exact' });
    if (query.status) q = q.eq('status', query.status);
    if (query.q) {
      const term = query.q.replace(/[%_,()\\]/g, ' ').trim();
      if (term) q = q.or(`title.ilike.%${term}%,summary.ilike.%${term}%`);
    }
    const from = (query.page - 1) * query.limit;
    const { data, count, error } = await q.order('created_at', { ascending: false }).range(from, from + query.limit - 1);
    if (error) throw new Error(`Could not list articles: ${error.message}`);
    return { total: count ?? 0, page: query.page, limit: query.limit, data: (data as unknown as Row[]).map(withCoverFlags) };
  }

  async adminGet(id: string) {
    const { data, error } = await this.supabase.admin.from('articles').select(`${CARD},content,category_id`).eq('id', id).maybeSingle();
    if (error) throw new Error(`Could not load the article: ${error.message}`);
    if (!data) throw new NotFoundException('Article not found');
    return withCoverFlags(data as unknown as Row);
  }

  /** A free address: the wanted one, or "-2", "-3"… after it. */
  private async freeSlug(wanted: string, ignoreId?: string) {
    const base = slugify(wanted) || `article-${Math.random().toString(36).slice(2, 8)}`;
    const { data, error } = await this.supabase.admin.from('articles').select('id,slug').like('slug', `${base.replace(/[%_]/g, '')}%`);
    if (error) throw new Error(`Could not check the address: ${error.message}`);
    const taken = new Set(data.filter((r) => r.id !== ignoreId).map((r) => r.slug));
    if (!taken.has(base)) return base;
    for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
  }

  async create(authorId: string, dto: CreateArticleDto) {
    const content = cleanArticleHtml(dto.content);
    if (dto.status === 'published' && isBlankHtml(content)) throw new BadRequestException('A published article needs a body');
    const row = {
      title: dto.title,
      summary: dto.summary || null,
      content,
      reading_minutes: readingMinutes(content),
      category_id: dto.category_id ?? null,
      slug: await this.freeSlug(dto.slug?.trim() || dto.title),
      status: dto.status,
      published_at: dto.status === 'published' ? new Date().toISOString() : null,
      author_id: authorId,
    };
    const { data, error } = await this.supabase.admin.from('articles').insert(row).select('id').single();
    if (error) throw new Error(`Could not create the article: ${error.message}`);
    this.cache.clear();
    return this.adminGet(data.id);
  }

  async update(id: string, dto: UpdateArticleDto) {
    const { data: current, error } = await this.supabase.admin.from('articles').select('id,status,published_at,content').eq('id', id).maybeSingle();
    if (error) throw new Error(`Could not load the article: ${error.message}`);
    if (!current) throw new NotFoundException('Article not found');
    const patch: Row = {};
    if (dto.title !== undefined) patch.title = dto.title;
    if (dto.summary !== undefined) patch.summary = dto.summary || null;
    if (dto.category_id !== undefined) patch.category_id = dto.category_id;
    if (dto.slug !== undefined && dto.slug.trim()) patch.slug = await this.freeSlug(dto.slug, id);
    let body = current.content as string;
    if (dto.content !== undefined) {
      body = cleanArticleHtml(dto.content);
      patch.content = body;
      patch.reading_minutes = readingMinutes(body);
    }
    if (dto.status !== undefined) {
      patch.status = dto.status;
      // the first publication sets the date; later draft/publish switches keep it
      if (dto.status === 'published' && !current.published_at) patch.published_at = new Date().toISOString();
    }
    if ((patch.status ?? current.status) === 'published' && isBlankHtml(body)) throw new BadRequestException('A published article needs a body');
    const { error: e2 } = await this.supabase.admin.from('articles').update(patch).eq('id', id);
    if (e2) throw new Error(`Could not save the article: ${e2.message}`);
    this.cache.clear();
    return this.adminGet(id);
  }

  async remove(id: string) {
    const { data, error } = await this.supabase.admin.from('articles').select('id,cover_path').eq('id', id).maybeSingle();
    if (error) throw new Error(`Could not load the article: ${error.message}`);
    if (!data) throw new NotFoundException('Article not found');
    if (data.cover_path) await this.supabase.admin.storage.from(COVER_BUCKET).remove([data.cover_path]);
    const { error: e2 } = await this.supabase.admin.from('articles').delete().eq('id', id);
    if (e2) throw new Error(`Could not delete the article: ${e2.message}`);
    this.cache.clear();
    return { id, deleted: true };
  }

  async setCover(id: string, file: Buffer) {
    const kind = sniffFile(file);
    if (!kind || kind.ext === 'pdf') throw new BadRequestException('Only PNG, JPG or WEBP images are accepted');
    const { data: art, error } = await this.supabase.admin.from('articles').select('id,cover_path').eq('id', id).maybeSingle();
    if (error) throw new Error(`Could not load the article: ${error.message}`);
    if (!art) throw new NotFoundException('Article not found');
    const path = `${id}.${kind.ext}`;
    const up = await this.supabase.admin.storage.from(COVER_BUCKET).upload(path, file, { contentType: kind.mime, upsert: true });
    if (up.error) throw new Error(`Upload failed: ${up.error.message}`);
    if (art.cover_path && art.cover_path !== path) await this.supabase.admin.storage.from(COVER_BUCKET).remove([art.cover_path]);
    const now = new Date().toISOString();
    const { error: e2 } = await this.supabase.admin.from('articles').update({ cover_path: path, cover_updated_at: now }).eq('id', id);
    if (e2) throw new Error(`Could not save the cover: ${e2.message}`);
    this.cache.clear();
    return { id, has_cover: true, cover_v: new Date(now).getTime() };
  }

  async removeCover(id: string) {
    const { data, error } = await this.supabase.admin.from('articles').select('id,cover_path').eq('id', id).maybeSingle();
    if (error) throw new Error(`Could not load the article: ${error.message}`);
    if (!data) throw new NotFoundException('Article not found');
    if (data.cover_path) await this.supabase.admin.storage.from(COVER_BUCKET).remove([data.cover_path]);
    const { error: e2 } = await this.supabase.admin.from('articles').update({ cover_path: null, cover_updated_at: null }).eq('id', id);
    if (e2) throw new Error(`Could not remove the cover: ${e2.message}`);
    this.cache.clear();
    return { id, has_cover: false, cover_v: null };
  }

  // ------------------------------------------------------------------ admin: categories

  async adminCategories() {
    const [cats, arts] = await Promise.all([
      this.supabase.admin.from('article_categories').select('id,slug,name,sort_order').order('sort_order').order('name'),
      this.supabase.admin.from('articles').select('category_id'),
    ]);
    if (cats.error) throw new Error(`Could not read categories: ${cats.error.message}`);
    if (arts.error) throw new Error(`Could not read articles: ${arts.error.message}`);
    const count = new Map<string, number>();
    for (const a of arts.data) if (a.category_id) count.set(a.category_id, (count.get(a.category_id) ?? 0) + 1);
    return { data: cats.data.map((c) => ({ ...c, articles: count.get(c.id) ?? 0 })) };
  }

  async createCategory(dto: CategoryDto) {
    const slug = slugify(dto.slug?.trim() || dto.name) || `cat-${Math.random().toString(36).slice(2, 8)}`;
    const { data, error } = await this.supabase.admin.from('article_categories')
      .insert({ name: dto.name, slug, sort_order: dto.sort_order ?? 0 }).select('id,slug,name,sort_order').single();
    if (error) {
      if (error.code === '23505') throw new ConflictException('A category with this address already exists');
      throw new Error(`Could not create the category: ${error.message}`);
    }
    this.cache.clear();
    return data;
  }

  async updateCategory(id: string, dto: UpdateCategoryDto) {
    const patch: Row = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.sort_order !== undefined) patch.sort_order = dto.sort_order;
    if (dto.slug !== undefined && dto.slug.trim()) patch.slug = slugify(dto.slug);
    const { data, error } = await this.supabase.admin.from('article_categories').update(patch).eq('id', id).select('id,slug,name,sort_order').maybeSingle();
    if (error) {
      if (error.code === '23505') throw new ConflictException('A category with this address already exists');
      throw new Error(`Could not save the category: ${error.message}`);
    }
    if (!data) throw new NotFoundException('Category not found');
    this.cache.clear();
    return data;
  }

  /** Articles of a deleted category are kept (their category becomes empty). */
  async removeCategory(id: string) {
    const { error } = await this.supabase.admin.from('article_categories').delete().eq('id', id);
    if (error) throw new Error(`Could not delete the category: ${error.message}`);
    this.cache.clear();
    return { id, deleted: true };
  }
}
