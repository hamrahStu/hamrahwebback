-- Explicit privileges for the API roles (tables made by migrations get none by default).
-- RLS is enabled on every table, so these grants are the outer gate and RLS the inner one.

-- Backend (NestJS) uses the secret key = service_role
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- Anonymous visitors: read-only access to public catalog/content (RLS filters drafts etc.)
grant usage on schema public to anon, authenticated;
grant select on public.programs, public.scholarships, public.article_categories,
  public.articles, public.faqs to anon;

-- Signed-in users: RLS decides which rows (own data / admin)
grant select on public.programs, public.scholarships, public.article_categories,
  public.articles, public.faqs to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.student_details, public.applications,
  public.application_documents to authenticated;
grant select on public.document_requests, public.application_status_history to authenticated;
grant select, update on public.notifications to authenticated;
-- admin-only tables / admin writes (policies restrict to is_admin())
grant insert, update, delete on public.programs, public.scholarships, public.article_categories,
  public.articles, public.faqs, public.document_requests to authenticated;
grant insert, delete on public.profiles, public.notifications to authenticated;
grant select, insert, update, delete on public.application_notes, public.import_batches to authenticated;
grant insert on public.application_status_history to authenticated;
