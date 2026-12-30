-- Public bucket for brand images that must be reachable by address alone (the logo in sign-up / reset
-- emails: mail apps cannot log in to load a picture). Nothing private goes here. Only the service key
-- can write; everyone can read by URL. Small images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand', 'brand', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
