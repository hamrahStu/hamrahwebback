-- Programs filters accept SEVERAL values per filter (a value matches if ANY chosen one matches).
-- Filters of different kinds still combine with AND. Old single-value signature is replaced.
drop function if exists public.search_programs(text, text, integer, text, text, text, text, text, text, text, text, text, text, text, numeric, numeric);

create or replace function public.search_programs(
  p_q text[] default null,               -- title contains ANY of these texts
  p_university text default null,        -- text contained in the university name
  p_institution_id integer[] default null,
  p_city text[] default null,
  p_country text[] default null,
  p_faculty text[] default null,         -- academic unit
  p_currency text[] default null,
  p_campus text default null,
  p_qualification text[] default null,
  p_language text[] default null,        -- exact values, e.g. 'English' or '30% English'
  p_language_group text[] default null,  -- text contained, e.g. 'English' also matches mixed/partial
  p_study_period text[] default null,
  p_term text[] default null,            -- academic term of a price row
  p_availability text[] default null,    -- price row availability (English or Persian words)
  p_min_tuition numeric default null,
  p_max_tuition numeric default null
) returns setof public.programs
language sql stable
set search_path = public as $$
  select pr.*
  from public.programs pr
  where (p_q is null or exists (select 1 from unnest(p_q) t where strpos(lower(pr.title), lower(t)) > 0))
    and (p_university is null or strpos(lower(pr.institution), lower(p_university)) > 0)
    and (p_institution_id is null or pr.institution_id = any(p_institution_id))
    and (p_city is null or pr.city = any(p_city))
    and (p_country is null or pr.country = any(p_country))
    and (p_faculty is null or pr.academic_unit = any(p_faculty))
    and (p_currency is null or pr.currency_code = any(p_currency))
    and (p_campus is null or pr.campus_name = p_campus)
    and (p_qualification is null or pr.qualification = any(p_qualification))
    and (
      (p_language is null and p_language_group is null)
      or (p_language is not null and pr.instruction_language = any(p_language))
      or (p_language_group is not null and exists (
            select 1 from unnest(p_language_group) g where strpos(lower(pr.instruction_language), lower(g)) > 0))
    )
    and (p_study_period is null or pr.study_period = any(p_study_period))
    and (
      (p_term is null and p_availability is null and p_min_tuition is null and p_max_tuition is null)
      or exists (
        select 1
        from jsonb_array_elements(
          case when jsonb_typeof(pr.pricing) = 'array' then pr.pricing else '[]'::jsonb end
        ) as x
        where (p_term is null or x ->> 'academicTerm' = any(p_term))
          and (p_availability is null or public.availability_key(x ->> 'availability')
                 in (select public.availability_key(a) from unnest(p_availability) a))
          and (p_min_tuition is null or public.program_price(x) >= p_min_tuition)
          and (p_max_tuition is null or public.program_price(x) <= p_max_tuition)
      )
    )
$$;

revoke all on function public.search_programs(text[], text, integer[], text[], text[], text[], text[], text, text[], text[], text[], text[], text[], text[], numeric, numeric) from public, anon, authenticated;
grant execute on function public.search_programs(text[], text, integer[], text[], text[], text[], text[], text, text[], text[], text[], text[], text[], text[], numeric, numeric) to service_role;
