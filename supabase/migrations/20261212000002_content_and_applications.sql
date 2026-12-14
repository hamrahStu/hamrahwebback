-- Knowledge base + applications workflow

create type public.publish_status as enum ('draft', 'published');
create type public.application_status as enum
  ('draft', 'submitted', 'in_review', 'documents_required', 'approved', 'rejected', 'completed');
create type public.document_type as enum
  ('passport', 'diploma', 'transcript', 'language_certificate', 'photo', 'other');
create type public.document_status as enum ('uploaded', 'accepted', 'rejected');

-- Knowledge base
create table public.article_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  sort_order int not null default 0
);

create table public.articles (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.article_categories(id) on delete set null,
  slug text not null unique,
  title text not null,
  summary text,
  content text not null default '',
  cover_url text,
  status public.publish_status not null default 'draft',
  published_at timestamptz,
  author_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_articles_updated before update on public.articles
  for each row execute function public.set_updated_at();
create index on public.articles (status, published_at desc);

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer text not null,
  sort_order int not null default 0,
  status public.publish_status not null default 'published'
);

-- Student details (1:1 with profile). Reused as the source for every application.
create table public.student_details (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  first_name text,
  last_name text,
  birth_date date,
  nationality text,
  gender text,
  passport_number text,
  address text,
  -- education
  last_degree text,
  gpa numeric(5,2),
  previous_major text,
  graduation_year smallint,
  updated_at timestamptz not null default now()
);
create trigger trg_student_details_updated before update on public.student_details
  for each row execute function public.set_updated_at();

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  program_id uuid not null references public.programs(id) on delete restrict,
  status public.application_status not null default 'draft',
  current_step smallint not null default 1 check (current_step between 1 and 6),
  snapshot jsonb not null default '{}',   -- student data frozen at submit time
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_applications_updated before update on public.applications
  for each row execute function public.set_updated_at();
create index on public.applications (student_id);
create index on public.applications (status);
-- a student can have only one active draft per program
create unique index applications_one_draft_per_program
  on public.applications (student_id, program_id) where status = 'draft';

create table public.application_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  type public.document_type not null,
  file_name text not null,
  storage_path text not null,            -- path inside the private 'documents' bucket
  status public.document_status not null default 'uploaded',
  review_comment text,
  created_at timestamptz not null default now()
);
create index on public.application_documents (application_id);

-- Admin asks the student for missing/extra documents
create table public.document_requests (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  document_type public.document_type not null,
  message text,
  requested_by uuid references public.profiles(id) on delete set null,
  fulfilled_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.document_requests (application_id);

create table public.application_status_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  from_status public.application_status,
  to_status public.application_status not null,
  changed_by uuid references public.profiles(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index on public.application_status_history (application_id);

-- Internal admin-only notes
create table public.application_notes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);
create index on public.application_notes (application_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text,
  application_id uuid references public.applications(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, read_at);

-- JSON import: upload -> preview (staged) -> approve -> applied
create type public.import_status as enum ('pending', 'applied', 'rejected');
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references public.profiles(id) on delete set null,
  status public.import_status not null default 'pending',
  payload jsonb not null,
  summary jsonb not null default '{}',   -- counts of create/update computed at preview time
  created_at timestamptz not null default now(),
  applied_at timestamptz
);

-- Log every status change automatically
create or replace function public.log_application_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.application_status_history (application_id, from_status, to_status, changed_by)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, auth.uid());
  end if;
  return new;
end $$;
create trigger trg_application_status after insert or update on public.applications
  for each row execute function public.log_application_status();
