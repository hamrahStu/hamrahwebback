-- Core: enums, profiles, admin helper, catalog (universities, programs, scholarships)

create type public.user_role as enum ('student', 'admin');
create type public.degree_level as enum ('associate', 'bachelor', 'master', 'phd');
create type public.admission_type as enum ('regular', 'scholarship', 'transfer', 'other');

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- One profile per auth user (auth itself is handled by Supabase Auth)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null default 'student',
  full_name text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- Auto-create profile on signup (role is always 'student'; admins are promoted manually)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Catalog
create table public.universities (
  id uuid primary key default gen_random_uuid(),
  external_id text unique,              -- key used by JSON import (upsert)
  slug text not null unique,
  name text not null,
  name_fa text,
  city text,
  country text not null default 'Turkey',
  description text,
  logo_url text,
  website text,
  is_active boolean not null default true,
  extra jsonb not null default '{}',    -- anything from the JSON we don't model yet
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_universities_updated before update on public.universities
  for each row execute function public.set_updated_at();
create index on public.universities (city);

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  external_id text unique,
  university_id uuid not null references public.universities(id) on delete cascade,
  slug text not null unique,
  name text not null,
  name_fa text,
  level public.degree_level not null,
  language text,                        -- teaching language
  admission_type public.admission_type not null default 'regular',
  tuition_amount numeric(12,2),
  tuition_currency text not null default 'USD',
  duration_years numeric(3,1),
  description text,
  requirements text,
  accepting_applications boolean not null default true, -- admin toggle: can students apply?
  is_active boolean not null default true,
  extra jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_programs_updated before update on public.programs
  for each row execute function public.set_updated_at();
create index on public.programs (university_id);
create index on public.programs (level, language);

create table public.scholarships (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text,
  university_id uuid references public.universities(id) on delete set null,
  coverage_percent smallint check (coverage_percent between 0 and 100),
  conditions text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_scholarships_updated before update on public.scholarships
  for each row execute function public.set_updated_at();
