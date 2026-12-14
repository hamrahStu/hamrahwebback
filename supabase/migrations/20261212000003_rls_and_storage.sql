-- Row Level Security. The NestJS backend uses the secret key (bypasses RLS);
-- these policies protect any direct client access and enforce "own data only".

alter table public.profiles enable row level security;
alter table public.universities enable row level security;
alter table public.programs enable row level security;
alter table public.scholarships enable row level security;
alter table public.article_categories enable row level security;
alter table public.articles enable row level security;
alter table public.faqs enable row level security;
alter table public.student_details enable row level security;
alter table public.applications enable row level security;
alter table public.application_documents enable row level security;
alter table public.document_requests enable row level security;
alter table public.application_status_history enable row level security;
alter table public.application_notes enable row level security;
alter table public.notifications enable row level security;
alter table public.import_batches enable row level security;

-- profiles: own row (role can't be self-changed), admin sees all
create policy profiles_select on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from public.profiles where id = auth.uid()));
create policy profiles_admin_all on public.profiles for all using (public.is_admin()) with check (public.is_admin());

-- public catalog: anyone reads active rows, admin manages
create policy universities_read on public.universities for select using (is_active or public.is_admin());
create policy universities_admin on public.universities for all using (public.is_admin()) with check (public.is_admin());
create policy programs_read on public.programs for select using (is_active or public.is_admin());
create policy programs_admin on public.programs for all using (public.is_admin()) with check (public.is_admin());
create policy scholarships_read on public.scholarships for select using (is_active or public.is_admin());
create policy scholarships_admin on public.scholarships for all using (public.is_admin()) with check (public.is_admin());

-- knowledge base
create policy categories_read on public.article_categories for select using (true);
create policy categories_admin on public.article_categories for all using (public.is_admin()) with check (public.is_admin());
create policy articles_read on public.articles for select using (status = 'published' or public.is_admin());
create policy articles_admin on public.articles for all using (public.is_admin()) with check (public.is_admin());
create policy faqs_read on public.faqs for select using (status = 'published' or public.is_admin());
create policy faqs_admin on public.faqs for all using (public.is_admin()) with check (public.is_admin());

-- student data: own only
create policy details_own on public.student_details for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy details_admin on public.student_details for select using (public.is_admin());

create policy applications_own_select on public.applications for select using (student_id = auth.uid());
create policy applications_own_insert on public.applications for insert
  with check (student_id = auth.uid() and status = 'draft');
-- students may only edit drafts (or move draft->submitted); admins change status
create policy applications_own_update on public.applications for update
  using (student_id = auth.uid() and status = 'draft')
  with check (student_id = auth.uid() and status in ('draft', 'submitted'));
create policy applications_admin on public.applications for all using (public.is_admin()) with check (public.is_admin());

create policy docs_own on public.application_documents for all
  using (exists (select 1 from public.applications a where a.id = application_id and a.student_id = auth.uid()))
  with check (exists (select 1 from public.applications a where a.id = application_id and a.student_id = auth.uid()));
create policy docs_admin on public.application_documents for all using (public.is_admin()) with check (public.is_admin());

create policy docreq_own_select on public.document_requests for select
  using (exists (select 1 from public.applications a where a.id = application_id and a.student_id = auth.uid()));
create policy docreq_admin on public.document_requests for all using (public.is_admin()) with check (public.is_admin());

create policy history_own on public.application_status_history for select
  using (exists (select 1 from public.applications a where a.id = application_id and a.student_id = auth.uid()));
create policy history_admin on public.application_status_history for select using (public.is_admin());

create policy notes_admin on public.application_notes for all using (public.is_admin()) with check (public.is_admin());

create policy notifications_own_select on public.notifications for select using (user_id = auth.uid());
create policy notifications_own_update on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_admin on public.notifications for all using (public.is_admin()) with check (public.is_admin());

create policy imports_admin on public.import_batches for all using (public.is_admin()) with check (public.is_admin());

-- Private storage bucket for student documents: files live under <user_id>/...
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 10485760)
on conflict (id) do nothing;

create policy documents_own on storage.objects for all
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy documents_admin on storage.objects for all
  using (bucket_id = 'documents' and public.is_admin())
  with check (bucket_id = 'documents' and public.is_admin());
