import { z } from 'zod';

export const listUniversitiesQuery = z.object({
  q: z.string().trim().min(1).max(100).refine((v) => !v.includes('\u0000'), 'Invalid text').optional(),          // text in the university name
  city: z.string().trim().min(1).max(100).optional(),       // exact municipality name
  country: z.string().trim().min(1).max(100).optional(),    // exact nation name
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});
export type ListUniversitiesQuery = z.infer<typeof listUniversitiesQuery>;

export const univKeyParam = z.coerce.number().int().min(1);

/** ?w=<pixels> asks for a smaller copy; ?v=<logo_v> only makes the URL change when the logo changes. */
export const logoQuery = z.object({ w: z.coerce.number().int().min(32).max(800).optional(), v: z.string().max(40).optional() });
export type LogoQuery = z.infer<typeof logoQuery>;
