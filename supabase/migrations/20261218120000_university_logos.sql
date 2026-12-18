-- University logos. The picture itself lives in a private storage bucket; the backend serves it
-- (GET /api/universities/:key/logo), so the frontend never talks to Supabase.
-- logo_path / logo_updated_at are NOT part of the universities JSON, so a JSON import never
-- touches them (imports only write the JSON columns).
alter table public.universities
  add column logo_path text,            -- object name inside the bucket, e.g. "53.png"
  add column logo_updated_at timestamptz;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('university-logos', 'university-logos', false, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
