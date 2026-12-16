import { z } from 'zod';

export const listUniversitiesQuery = z.object({
  q: z.string().trim().min(1).max(100).optional(),          // text in the university name
  city: z.string().trim().min(1).max(100).optional(),       // exact municipality name
  country: z.string().trim().min(1).max(100).optional(),    // exact nation name
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});
export type ListUniversitiesQuery = z.infer<typeof listUniversitiesQuery>;

export const univKeyParam = z.coerce.number().int().min(1);
