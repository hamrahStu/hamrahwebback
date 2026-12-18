-- "Smart" filters: for every filter box, how many programs each value would give if it were chosen,
-- given ALL THE OTHER boxes' current choices (the box's own choice is left out, so you can still add
-- a second value to it). Same parameters as search_programs, plus the list of language groups.
create or replace function public.program_facets(
  p_q text[] default null, p_university text default null, p_institution_id integer[] default null,
  p_city text[] default null, p_country text[] default null, p_faculty text[] default null,
  p_currency text[] default null, p_campus text default null, p_qualification text[] default null,
  p_language text[] default null, p_language_group text[] default null, p_study_period text[] default null,
  p_term text[] default null, p_availability text[] default null,
  p_min_tuition numeric default null, p_max_tuition numeric default null,
  p_groups text[] default '{}'
) returns jsonb
language plpgsql stable
set search_path = public as $$
declare
  out jsonb := '{}';
  r jsonb;
begin
  select coalesce(jsonb_object_agg(v, c), '{}') into r from (
    select pr.institution_id::text as v, count(*) as c from public.search_programs(p_q => p_q, p_university => p_university, p_institution_id => null, p_city => p_city, p_country => p_country, p_faculty => p_faculty, p_currency => p_currency, p_campus => p_campus, p_qualification => p_qualification, p_language => p_language, p_language_group => p_language_group, p_study_period => p_study_period, p_term => p_term, p_availability => p_availability, p_min_tuition => p_min_tuition, p_max_tuition => p_max_tuition) pr where pr.institution_id is not null group by 1) t;
  out := out || jsonb_build_object('institutionId', r);
  select coalesce(jsonb_object_agg(v, c), '{}') into r from (
    select pr.academic_unit as v, count(*) as c from public.search_programs(p_q => p_q, p_university => p_university, p_institution_id => p_institution_id, p_city => p_city, p_country => p_country, p_faculty => null, p_currency => p_currency, p_campus => p_campus, p_qualification => p_qualification, p_language => p_language, p_language_group => p_language_group, p_study_period => p_study_period, p_term => p_term, p_availability => p_availability, p_min_tuition => p_min_tuition, p_max_tuition => p_max_tuition) pr where pr.academic_unit is not null group by 1) t;
  out := out || jsonb_build_object('faculties', r);
  select coalesce(jsonb_object_agg(v, c), '{}') into r from (
    select pr.title as v, count(*) as c from public.search_programs(p_q => null, p_university => p_university, p_institution_id => p_institution_id, p_city => p_city, p_country => p_country, p_faculty => p_faculty, p_currency => p_currency, p_campus => p_campus, p_qualification => p_qualification, p_language => p_language, p_language_group => p_language_group, p_study_period => p_study_period, p_term => p_term, p_availability => p_availability, p_min_tuition => p_min_tuition, p_max_tuition => p_max_tuition) pr where pr.title is not null group by 1) t;
  out := out || jsonb_build_object('titles', r);
  select coalesce(jsonb_object_agg(v, c), '{}') into r from (
    select pr.qualification as v, count(*) as c from public.search_programs(p_q => p_q, p_university => p_university, p_institution_id => p_institution_id, p_city => p_city, p_country => p_country, p_faculty => p_faculty, p_currency => p_currency, p_campus => p_campus, p_qualification => null, p_language => p_language, p_language_group => p_language_group, p_study_period => p_study_period, p_term => p_term, p_availability => p_availability, p_min_tuition => p_min_tuition, p_max_tuition => p_max_tuition) pr where pr.qualification is not null group by 1) t;
  out := out || jsonb_build_object('qualifications', r);
  select coalesce(jsonb_object_agg(v, c), '{}') into r from (
    select pr.country as v, count(*) as c from public.search_programs(p_q => p_q, p_university => p_university, p_institution_id => p_institution_id, p_city => p_city, p_country => null, p_faculty => p_faculty, p_currency => p_currency, p_campus => p_campus, p_qualification => p_qualification, p_language => p_language, p_language_group => p_language_group, p_study_period => p_study_period, p_term => p_term, p_availability => p_availability, p_min_tuition => p_min_tuition, p_max_tuition => p_max_tuition) pr where pr.country is not null group by 1) t;
  out := out || jsonb_build_object('countries', r);
  select coalesce(jsonb_object_agg(v, c), '{}') into r from (
    select pr.city as v, count(*) as c from public.search_programs(p_q => p_q, p_university => p_university, p_institution_id => p_institution_id, p_city => null, p_country => p_country, p_faculty => p_faculty, p_currency => p_currency, p_campus => p_campus, p_qualification => p_qualification, p_language => p_language, p_language_group => p_language_group, p_study_period => p_study_period, p_term => p_term, p_availability => p_availability, p_min_tuition => p_min_tuition, p_max_tuition => p_max_tuition) pr where pr.city is not null group by 1) t;
  out := out || jsonb_build_object('cities', r);
  select coalesce(jsonb_object_agg(v, c), '{}') into r from (
    select pr.study_period as v, count(*) as c from public.search_programs(p_q => p_q, p_university => p_university, p_institution_id => p_institution_id, p_city => p_city, p_country => p_country, p_faculty => p_faculty, p_currency => p_currency, p_campus => p_campus, p_qualification => p_qualification, p_language => p_language, p_language_group => p_language_group, p_study_period => null, p_term => p_term, p_availability => p_availability, p_min_tuition => p_min_tuition, p_max_tuition => p_max_tuition) pr where pr.study_period is not null group by 1) t;
  out := out || jsonb_build_object('studyPeriods', r);
  select coalesce(jsonb_object_agg(v, c), '{}') into r from (
    select pr.currency_code as v, count(*) as c from public.search_programs(p_q => p_q, p_university => p_university, p_institution_id => p_institution_id, p_city => p_city, p_country => p_country, p_faculty => p_faculty, p_currency => null, p_campus => p_campus, p_qualification => p_qualification, p_language => p_language, p_language_group => p_language_group, p_study_period => p_study_period, p_term => p_term, p_availability => p_availability, p_min_tuition => p_min_tuition, p_max_tuition => p_max_tuition) pr where pr.currency_code is not null group by 1) t;
  out := out || jsonb_build_object('currencies', r);
  select coalesce(jsonb_object_agg(v, c), '{}') into r from (
    select pr.instruction_language as v, count(*) as c from public.search_programs(p_q => p_q, p_university => p_university, p_institution_id => p_institution_id, p_city => p_city, p_country => p_country, p_faculty => p_faculty, p_currency => p_currency, p_campus => p_campus, p_qualification => p_qualification, p_language => null, p_language_group => null, p_study_period => p_study_period, p_term => p_term, p_availability => p_availability, p_min_tuition => p_min_tuition, p_max_tuition => p_max_tuition) pr where pr.instruction_language is not null group by 1) t;
  out := out || jsonb_build_object('languages', r);
  select coalesce(jsonb_object_agg(g, c), '{}') into r from (
    select g, count(*) as c from public.search_programs(p_q => p_q, p_university => p_university, p_institution_id => p_institution_id, p_city => p_city, p_country => p_country, p_faculty => p_faculty, p_currency => p_currency, p_campus => p_campus, p_qualification => p_qualification, p_language => null, p_language_group => null, p_study_period => p_study_period, p_term => p_term, p_availability => p_availability, p_min_tuition => p_min_tuition, p_max_tuition => p_max_tuition) pr, unnest(p_groups) g
    where strpos(lower(pr.instruction_language), lower(g)) > 0 group by g) t;
  out := out || jsonb_build_object('languageGroups', r);
  select coalesce(jsonb_object_agg(v, c), '{}') into r from (
    select x ->> 'academicTerm' as v, count(distinct pr.program_id) as c from public.search_programs(p_q => p_q, p_university => p_university, p_institution_id => p_institution_id, p_city => p_city, p_country => p_country, p_faculty => p_faculty, p_currency => p_currency, p_campus => p_campus, p_qualification => p_qualification, p_language => p_language, p_language_group => p_language_group, p_study_period => p_study_period, p_term => null, p_availability => p_availability, p_min_tuition => p_min_tuition, p_max_tuition => p_max_tuition) pr,
      jsonb_array_elements(case when jsonb_typeof(pr.pricing) = 'array' then pr.pricing else '[]'::jsonb end) x
    where x ->> 'academicTerm' is not null group by 1) t;
  out := out || jsonb_build_object('terms', r);
  select coalesce(jsonb_object_agg(v, c), '{}') into r from (
    select x ->> 'availability' as v, count(distinct pr.program_id) as c from public.search_programs(p_q => p_q, p_university => p_university, p_institution_id => p_institution_id, p_city => p_city, p_country => p_country, p_faculty => p_faculty, p_currency => p_currency, p_campus => p_campus, p_qualification => p_qualification, p_language => p_language, p_language_group => p_language_group, p_study_period => p_study_period, p_term => p_term, p_availability => null, p_min_tuition => p_min_tuition, p_max_tuition => p_max_tuition) pr,
      jsonb_array_elements(case when jsonb_typeof(pr.pricing) = 'array' then pr.pricing else '[]'::jsonb end) x
    where x ->> 'availability' is not null group by 1) t;
  out := out || jsonb_build_object('availabilities', r);
  return out;
end
$$;

revoke all on function public.program_facets(text[], text, integer[], text[], text[], text[], text[], text, text[], text[], text[], text[], text[], text[], numeric, numeric, text[]) from public, anon, authenticated;
grant execute on function public.program_facets(text[], text, integer[], text[], text[], text[], text[], text, text[], text[], text[], text[], text[], text[], numeric, numeric, text[]) to service_role;
