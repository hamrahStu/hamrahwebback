-- 1) Limits enforced in the database too (the backend checks first and gives friendly messages;
--    these triggers are the safety net for parallel requests). Each one takes a lock per student /
--    application, so two requests at the same moment cannot both slip under the limit.
--    Max 5 OPEN applications per student (open = not rejected/completed); max 7 documents per application.

create or replace function public.limit_open_applications() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('open-apps:' || new.student_id::text));
  if (select count(*) from public.applications
        where student_id = new.student_id and status not in ('rejected', 'completed')) >= 5 then
    raise exception 'You can have at most 5 open applications' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.limit_application_documents() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('app-docs:' || new.application_id::text));
  if (select count(*) from public.application_documents where application_id = new.application_id) >= 7 then
    raise exception 'Too many documents on this application' using errcode = 'P0001';
  end if;
  return new;
end $$;

revoke all on function public.limit_open_applications() from public, anon, authenticated;
revoke all on function public.limit_application_documents() from public, anon, authenticated;

drop trigger if exists limit_open_applications on public.applications;
create trigger limit_open_applications before insert on public.applications
  for each row execute function public.limit_open_applications();
drop trigger if exists limit_application_documents on public.application_documents;
create trigger limit_application_documents before insert on public.application_documents
  for each row execute function public.limit_application_documents();

-- 2) The same file cannot be uploaded twice into one application: a SHA-256 of the file content is
--    stored (rows that existed before this migration have none and are simply not compared).
alter table public.application_documents add column if not exists file_hash text;
create unique index if not exists application_documents_app_hash_uq
  on public.application_documents (application_id, file_hash) where file_hash is not null;

-- 3) Lock the side doors. The website only talks to the NestJS backend, which uses the secret
--    (service_role) key, so signed-in users / anonymous visitors need NO direct table or storage rights.
--    (Supabase had granted them wide rights by default; row level security stayed on as a second lock.)
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

drop policy if exists documents_own on storage.objects;
drop policy if exists documents_admin on storage.objects;
