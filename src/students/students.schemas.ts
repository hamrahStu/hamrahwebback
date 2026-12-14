import { z } from 'zod';

const text = (max: number) =>
  z.string().trim().max(max).transform((v) => (v === '' ? null : v)).nullable().optional();

/** All fields optional: the wizard saves one step at a time (drafts). */
export const detailsSchema = z.object({
  // contact (stored on the profile)
  phone: z
    .string().trim().regex(/^\+?[0-9 ()-]{5,30}$/, 'Invalid phone number')
    .nullable().optional(),
  // step 1: personal
  first_name: text(80),
  last_name: text(80),
  birth_date: z.iso
    .date()
    .refine((d) => d >= '1900-01-01' && d <= new Date().toISOString().slice(0, 10), 'Invalid birth date')
    .nullable().optional(),
  nationality: text(80),
  gender: z.enum(['male', 'female', 'other']).nullable().optional(),
  passport_number: text(40),
  address: text(300),
  country_of_residence: text(80),
  // step 2: education
  last_degree: text(120),
  gpa: z.number().min(0).max(100).nullable().optional(),
  previous_major: text(120),
  previous_institution: text(160),
  graduation_year: z.number().int().min(1950).max(2100).nullable().optional(),
});
export type DetailsDto = z.infer<typeof detailsSchema>;

/** Every detail field that can be required before submitting (see REQUIRED_DETAILS in the env). */
export const DETAIL_FIELD_NAMES = [
  'phone', 'first_name', 'last_name', 'birth_date', 'nationality', 'gender', 'passport_number',
  'country_of_residence', 'last_degree', 'gpa', 'previous_major', 'graduation_year',
] as const;
export type DetailFieldName = (typeof DETAIL_FIELD_NAMES)[number];
