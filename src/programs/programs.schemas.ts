import { z } from 'zod';

/** A filter that may be repeated (?city=A&city=B); a value matches if ANY of them matches. */
const many = <T extends z.ZodType>(item: T) =>
  z.preprocess((v) => (v === undefined ? undefined : Array.isArray(v) ? v : [v]), z.array(item).min(1).max(200).optional());
// A NUL character (\u0000) cannot be stored or compared in PostgreSQL text: refuse it with a clean 400.
const str = (max: number) => z.string().trim().min(1).max(max).refine((v) => !v.includes('\u0000'), 'Invalid text');

export const listProgramsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  /** Text contained in the program title. */
  q: many(str(100)),
  /** Text contained in the university name. */
  university: z.string().trim().min(1).max(100).refine((v) => !v.includes('\u0000'), 'Invalid text').optional(),
  institutionId: many(z.coerce.number().int()),
  city: many(str(100)),
  /** Exact country, e.g. "Turkey". */
  country: many(str(100)),
  /** Exact faculty (academic unit) as stored, e.g. "Economics.and.Administrative.Sciences" (see /programs/filters). */
  faculty: many(str(200)),
  /** Exact currency code, e.g. "USD". */
  currency: many(str(10)),
  /** Exact campus name, e.g. "Taksim campus" (see /universities for each university's campuses). */
  campus: z.string().trim().min(1).max(150).optional(),
  /** Exact value as stored, e.g. "Bachelor" or "Master with Thesis" (see /programs/filters). */
  qualification: many(str(100)),
  /** Exact language value as stored, e.g. "English" or "30% English" (see /programs/filters). */
  language: many(str(100)),
  /** A language name contained in the value, e.g. "English" also matches "30% English" and "English / Turkish". */
  languageGroup: many(str(60)),
  /** Exact study period as stored, e.g. "4" (years). */
  studyPeriod: many(str(20)),
  /** Exact academic term of a price row, e.g. "2027 Spring". */
  term: many(str(60)),
  /** A price row with this availability exists: "Available", "Closed" or "Quota Full". */
  availability: many(str(50)),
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
