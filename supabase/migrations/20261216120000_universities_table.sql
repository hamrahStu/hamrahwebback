-- Universities: ONE flat table that mirrors the universities JSON 1:1 (values stored as-is),
-- exactly like `programs`. A new upload through the admin import only touches this table.
-- univ_key is the same number as programs.institution_id, so the two link up.

create table public.universities (
  id bigint generated always as identity primary key,
  univ_key integer not null unique,          -- univKey: stable key used for upserts
  institution_name text,
  official_site text,
  admission_calendar text,                   -- HTML text
  language_exam_schedule text,               -- HTML text
  language_requirements text,                -- HTML text
  application_documents text,                -- HTML text
  deposit_policy text,                       -- HTML text
  sibling_benefit text,                      -- HTML text
  advance_payment_benefit text,              -- HTML text
  payment_plan text,                         -- HTML text
  foundation_program text,                   -- HTML text
  nation_key integer,
  nation_name text,
  municipality_key integer,
  municipality_name text,
  information_sections jsonb                 -- [{sectionKey, heading, details(HTML)}], untouched
);
create index on public.universities (municipality_name);
create index on public.universities (nation_name);

alter table public.universities enable row level security;
create policy universities_read on public.universities for select using (true);
create policy universities_admin on public.universities for all using (public.is_admin()) with check (public.is_admin());

grant select on public.universities to anon, authenticated;
grant insert, update, delete on public.universities to authenticated;
grant all on public.universities to service_role;

-- The import history now knows which file type a batch belongs to.
alter table public.import_batches
  add column kind text not null default 'programs' check (kind in ('programs', 'universities'));
