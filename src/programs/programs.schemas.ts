import { z } from 'zod';

export const listProgramsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  /** Text contained in the program title. */
  q: z.string().trim().min(1).max(100).optional(),
  /** Text contained in the university name. */
  university: z.string().trim().min(1).max(100).optional(),
  institutionId: z.coerce.number().int().optional(),
  city: z.string().trim().min(1).max(100).optional(),
  /** Exact country, e.g. "Turkey". */
  country: z.string().trim().min(1).max(100).optional(),
  /** Exact faculty (academic unit) as stored, e.g. "Economics.and.Administrative.Sciences" (see /programs/filters). */
  faculty: z.string().trim().min(1).max(200).optional(),
  /** Exact currency code, e.g. "USD". */
  currency: z.string().trim().min(1).max(10).optional(),
  /** Exact campus name, e.g. "Taksim campus" (see /universities for each university's campuses). */
  campus: z.string().trim().min(1).max(150).optional(),
  /** Exact value as stored, e.g. "Bachelor" or "Master with Thesis" (see /programs/filters). */
  qualification: z.string().trim().min(1).max(100).optional(),
  /** Exact language value as stored, e.g. "English" or "30% English" (see /programs/filters). */
  language: z.string().trim().min(1).max(100).optional(),
  /** A language name contained in the value, e.g. "English" also matches "30% English" and "English / Turkish". */
  languageGroup: z.string().trim().min(1).max(60).optional(),
  /** Exact study period as stored, e.g. "4" (years). */
  studyPeriod: z.string().trim().min(1).max(20).optional(),
  /** Exact academic term of a price row, e.g. "2027 Spring". */
  term: z.string().trim().min(1).max(60).optional(),
  /** A price row with this availability exists: "Available", "Closed" or "Quota Full". */
  availability: z.string().trim().min(1).max(50).optional(),
  /** Yearly price in USD (the discounted tuition when set, otherwise the standard one). */
  minTuition: z.coerce.number().min(0).max(10_000_000).optional(),
  maxTuition: z.coerce.number().min(0).max(10_000_000).optional(),
});
export type ListProgramsQuery = z.infer<typeof listProgramsSchema>;

/** Price filters must agree: min cannot exceed max. */
export const listProgramsChecked = listProgramsSchema.refine(
  (q) => q.minTuition === undefined || q.maxTuition === undefined || q.minTuition <= q.maxTuition,
  { message: 'minTuition cannot be greater than maxTuition', path: ['minTuition'] },
);

export const programIdParam = z.coerce.number().int().positive();
