-- Student name on applications and application_documents, so the tables are readable on their own
-- (in the Supabase table editor, exports, reports). profiles.full_name stays the single source of truth:
--   * new rows get the name automatically (triggers)
--   * when a student changes their name in the profile, their rows follow
--   * existing rows are filled in once below
-- Purely additive: two nullable columns + triggers; no existing column, policy or API changes.

alter table public.applications          add column if not exists student_name text;
alter table public.application_documents add column if not exists student_name text;

comment on column public.applications.student_name is 'Copy of profiles.full_name, kept in sync by triggers (read-only convenience).';
comment on column public.application_documents.student_name is 'Copy of the application''s student_name, kept in sync by triggers (read-only convenience).';

-- one-time fill of the rows that already exist
update public.applications a
   set student_name = p.full_name
  from public.profiles p
 where p.id = a.student_id and a.student_name is distinct from p.full_name;

update public.application_documents d
   set student_name = a.student_name
  from public.applications a
 where a.id = d.application_id and d.student_name is distinct from a.student_name;

-- new application: take the name from the profile
create or replace function public.set_application_student_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select full_name into new.student_name from public.profiles where id = new.student_id;
  return new;
end $$;
drop trigger if exists trg_application_student_name on public.applications;
create trigger trg_application_student_name before insert on public.applications
  for each row execute function public.set_application_student_name();

-- new document: take the name from its application
create or replace function public.set_document_student_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select student_name into new.student_name from public.applications where id = new.application_id;
  return new;
end $$;
drop trigger if exists trg_document_student_name on public.application_documents;
create trigger trg_document_student_name before insert on public.application_documents
  for each row execute function public.set_document_student_name();

-- the student renames themselves: update their applications and those applications' documents
create or replace function public.sync_student_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.applications set student_name = new.full_name where student_id = new.id;
  update public.application_documents d set student_name = new.full_name
    from public.applications a where a.id = d.application_id and a.student_id = new.id;
  return new;
end $$;
drop trigger if exists trg_profiles_sync_student_name on public.profiles;
create trigger trg_profiles_sync_student_name after update of full_name on public.profiles
  for each row when (old.full_name is distinct from new.full_name)
  execute function public.sync_student_name();

-- these are trigger functions, never called through the API
revoke all on function public.set_application_student_name() from public, anon, authenticated;
revoke all on function public.set_document_student_name() from public, anon, authenticated;
revoke all on function public.sync_student_name() from public, anon, authenticated;
