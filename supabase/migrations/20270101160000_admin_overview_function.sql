-- Speed: the admin home page used 16 separate count queries; one function answers them in a single database call.
create or replace function public.admin_overview()
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'programs',            (select count(*) from programs),
    'universities',        (select count(*) from universities),
    'students',            (select count(*) from profiles where role = 'student'),
    'admins',              (select count(*) from profiles where role = 'admin'),
    'pending_imports',     (select count(*) from import_batches where status = 'pending'),
    'documents_to_review', (select count(*) from application_documents where status = 'uploaded'),
    'applications',        (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
                              from (select status::text as status, count(*) as n from applications group by status) s)
  );
$$;
revoke all on function public.admin_overview() from public, anon, authenticated;
grant execute on function public.admin_overview() to service_role;
