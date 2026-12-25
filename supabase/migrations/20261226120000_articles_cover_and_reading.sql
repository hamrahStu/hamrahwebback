-- Articles: cover picture (private bucket, served by the backend like the university logos)
-- and a stored reading time. The tables articles / article_categories already exist (empty).
alter table public.articles
  add column cover_path text,                 -- object name inside the bucket, e.g. "<article id>.webp"
  add column cover_updated_at timestamptz,    -- changes with every new cover: used as ?v= to bust caches
  add column reading_minutes smallint not null default 1;

-- Public list: published articles, newest first, optionally by category.
create index if not exists articles_category_published_idx
  on public.articles (category_id, published_at desc) where status = 'published';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('article-covers', 'article-covers', false, 3145728, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
