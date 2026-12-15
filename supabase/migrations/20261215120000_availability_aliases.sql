-- The programs may be stored with English values (Available / Closed / Quota Full) or with Persian
-- ones (باز / بسته / ظرفیت تکمیل). Both mean the same, so the availability filter compares a
-- normalised key. The function signature does not change.
create or replace function public.availability_key(v text) returns text
language sql immutable
set search_path = public as $$
  select case
    when v in ('Available', 'باز') then 'open'
    when v in ('Closed', 'بسته') then 'closed'
    when v in ('Quota Full', 'ظرفیت تکمیل') then 'full'
    else v
  end
$$;

create or replace function public.search_programs(
  p_q text default null,                 -- text contained in the title
  p_university text default null,        -- text contained in the university name
  p_institution_id integer default null,
  p_city text default null,
  p_country text default null,           -- exact country
  p_faculty text default null,           -- exact academic unit (faculty)
  p_currency text default null,          -- exact currency code
  p_campus text default null,            -- exact campus name
  p_qualification text default null,     -- exact value
  p_language text default null,          -- exact value, e.g. 'English' or '30% English'
  p_language_group text default null,    -- text contained, e.g. 'English' also matches mixed/partial
  p_study_period text default null,      -- exact value, e.g. '4'
  p_term text default null,              -- exact academic term of a price row
  p_availability text default null,      -- Available | Closed | Quota Full (price row)
  p_min_tuition numeric default null,
  p_max_tuition numeric default null
) returns setof public.programs
language sql stable
set search_path = public as $$
  select pr.*
  from public.programs pr
  where (p_q is null or strpos(lower(pr.title), lower(p_q)) > 0)
    and (p_university is null or strpos(lower(pr.institution), lower(p_university)) > 0)
    and (p_institution_id is null or pr.institution_id = p_institution_id)
    and (p_city is null or pr.city = p_city)
    and (p_country is null or pr.country = p_country)
    and (p_faculty is null or pr.academic_unit = p_faculty)
    and (p_currency is null or pr.currency_code = p_currency)
    and (p_campus is null or pr.campus_name = p_campus)
    and (p_qualification is null or pr.qualification = p_qualification)
    and (p_language is null or pr.instruction_language = p_language)
    and (p_language_group is null or strpos(lower(pr.instruction_language), lower(p_language_group)) > 0)
    and (p_study_period is null or pr.study_period = p_study_period)
    and (
      (p_term is null and p_availability is null and p_min_tuition is null and p_max_tuition is null)
      or exists (
        select 1
        from jsonb_array_elements(
          case when jsonb_typeof(pr.pricing) = 'array' then pr.pricing else '[]'::jsonb end
        ) as x
        where (p_term is null or x ->> 'academicTerm' = p_term)
          and (p_availability is null or public.availability_key(x ->> 'availability') = public.availability_key(p_availability))
          and (p_min_tuition is null or public.program_price(x) >= p_min_tuition)
          and (p_max_tuition is null or public.program_price(x) <= p_max_tuition)
      )
    )
$$;


revoke all on function public.availability_key(text) from public, anon, authenticated;
grant execute on function public.availability_key(text) to service_role;
