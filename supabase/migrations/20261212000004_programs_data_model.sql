-- Adapt catalog to the real programs dataset: campuses, per-term pricing, extra fees.

create table public.campuses (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities(id) on delete cascade,
  name text not null,
  city text,
  address text,
  unique (university_id, name)
);
create index on public.campuses (university_id);

alter table public.programs
  drop column tuition_amount,
  add column campus_id uuid references public.campuses(id) on delete set null,
  add column qualification text,              -- raw value, e.g. 'Master with Thesis'
  add column has_thesis boolean,              -- masters only
  add column academic_unit text,              -- faculty / institute
  add column deposit_amount numeric(12,2),
  add column deposit_info text,
  add column foundation_fee numeric(12,2),
  add column foundation_info text,
  add column remarks_html text;               -- admin-authored HTML from the source data
create index on public.programs (campus_id);

create type public.availability_status as enum ('available', 'closed', 'quota_full');

-- One row per program per academic term
create table public.program_prices (
  id uuid primary key default gen_random_uuid(),
  external_id text unique,                    -- priceId from source
  program_id uuid not null references public.programs(id) on delete cascade,
  academic_term text not null,                -- e.g. '2026 Full Semester'
  availability public.availability_status not null default 'closed',
  standard_tuition numeric(12,2),
  discounted_tuition numeric(12,2),
  cash_payment_amount numeric(12,2),
  unique (program_id, academic_term)
);
create index on public.program_prices (program_id);
create index on public.program_prices (availability);

alter table public.campuses enable row level security;
alter table public.program_prices enable row level security;
create policy campuses_read on public.campuses for select using (true);
create policy campuses_admin on public.campuses for all using (public.is_admin()) with check (public.is_admin());
create policy prices_read on public.program_prices for select using (true);
create policy prices_admin on public.program_prices for all using (public.is_admin()) with check (public.is_admin());

-- Application records which term the student is applying for
alter table public.applications add column academic_term text;
