-- A read-only "finder" for people (the Supabase table editor / SQL editor): one row per uploaded document with
-- who it belongs to, which program, and the exact storage path to look for in Storage > documents.
-- The view changes nothing in the app: the backend does not use it, and anon/authenticated get no access.
create or replace view public.document_finder with (security_invoker = true) as
select
  d.created_at                    as uploaded_at,
  d.student_name,
  u.email                         as student_email,
  p.institution                   as university,
  p.title                         as program,
  a.academic_term                 as term,
  a.status                        as application_status,
  d.type                          as document_type,
  d.file_name                     as original_file_name,
  d.status                        as document_status,
  d.storage_path                  as storage_path,          -- <student id>/<application id>/<file>
  a.student_id,
  d.application_id,
  d.id                            as document_id
from public.application_documents d
join public.applications a on a.id = d.application_id
left join public.programs p on p.program_id = a.program_id
left join auth.users u on u.id = a.student_id;

comment on view public.document_finder is 'Read-only helper: find a student''s document and its storage path. Filter by student_name, student_email or program.';
revoke all on public.document_finder from public, anon, authenticated;
