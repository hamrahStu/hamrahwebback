-- Replace the normalized catalog with ONE flat table that mirrors the source JSON
-- exactly (values stored as-is, no cleaning). A new JSON upload only touches this table.

-- 1. Remove dependents of the old catalog (all empty at this point)
alter table public.applications drop column program_id;
alter table public.scholarships drop column university_id;

drop table public.program_prices;
drop table public.programs;
drop table public.campuses;
drop table public.universities;
drop type public.availability_status;
drop type public.admission_type;
drop type public.degree_level;

-- 2. The flat table (column <-> JSON key, camelCase -> snake_case)
create table public.programs (
  id bigint generated always as identity primary key,
  program_id integer not null unique,        -- programId: stable key used for upserts
  title text,
  qualification text,
  academic_unit text,
  instruction_language text,
  study_period text,
  institution_id integer,
  institution text,
  official_website text,
  country text,
  city text,
  campus_name text,
  location text,
  currency_code text,
  deposit_amount text,
  deposit_info text,
  foundation_fee text,
  foundation_info text,
  remarks text,
  pricing jsonb                               -- pricing[] array, untouched
);
create index on public.programs (institution_id);
create index on public.programs (qualification);
create index on public.programs (instruction_language);
create index on public.programs (city);

alter table public.programs enable row level security;
create policy programs_read on public.programs for select using (true);
create policy programs_admin on public.programs for all using (public.is_admin()) with check (public.is_admin());

-- 3. Re-link other tables to the new table via the stable program_id
alter table public.applications
  add column program_id integer not null references public.programs(program_id) on delete restrict;
create unique index applications_one_draft_per_program
  on public.applications (student_id, program_id) where status = 'draft';
create index on public.applications (program_id);

alter table public.scholarships add column institution_id integer;  -- optional link to programs.institution_id
