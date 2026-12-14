-- Application wizard support:
--  * two more student fields
--  * one non-rejected application per student+program
--  * status changes go through ONE function so history always records who/why

alter table public.student_details
  add column country_of_residence text,
  add column previous_institution text;

-- A student may apply to many programs, but only once per program
-- (a rejected application does not block applying again).
drop index if exists public.applications_one_draft_per_program;
create unique index applications_one_open_per_program
  on public.applications (student_id, program_id) where status <> 'rejected';

-- History trigger: take the actor/note from the transaction settings set by
-- set_application_status() (the backend uses the service key, so auth.uid() is null).
create or replace function public.log_application_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  actor uuid;
  note_text text;
begin
  if tg_op = 'INSERT' then
    actor := new.student_id;
  else
    actor := coalesce(auth.uid(), nullif(current_setting('app.actor', true), '')::uuid);
    note_text := nullif(current_setting('app.note', true), '');
  end if;
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.application_status_history (application_id, from_status, to_status, changed_by, note)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, actor, note_text);
  end if;
  return new;
end $$;

-- Atomic, race-safe status change: only succeeds if the application is still in p_from.
create or replace function public.set_application_status(
  p_application uuid,
  p_from public.application_status,
  p_to public.application_status,
  p_actor uuid,
  p_note text default null,
  p_snapshot jsonb default null
) returns public.applications
language plpgsql security definer set search_path = public as $$
declare r public.applications;
begin
  perform set_config('app.actor', coalesce(p_actor::text, ''), true);
  perform set_config('app.note', coalesce(p_note, ''), true);
  update public.applications
     set status = p_to,
         submitted_at = case when p_to = 'submitted' then now() else submitted_at end,
         snapshot = coalesce(p_snapshot, snapshot)
   where id = p_application and status = p_from
   returning * into r;
  return r;  -- NULL when the application was not in p_from (someone else changed it)
end $$;

revoke all on function public.set_application_status(uuid, public.application_status, public.application_status, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.set_application_status(uuid, public.application_status, public.application_status, uuid, text, jsonb) to service_role;
