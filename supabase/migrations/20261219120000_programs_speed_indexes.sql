-- Speed: the programs list is sorted by (institution, title, program_id) and filtered by these columns.
create index if not exists programs_sort_idx on public.programs (institution, title, program_id);
create index if not exists programs_institution_id_idx on public.programs (institution_id);
create index if not exists programs_city_idx on public.programs (city);
create index if not exists programs_qualification_idx on public.programs (qualification);
create index if not exists programs_title_idx on public.programs (title);
create index if not exists applications_student_idx on public.applications (student_id, created_at desc);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
analyze public.programs;
