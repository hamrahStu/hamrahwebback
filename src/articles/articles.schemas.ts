import { z } from 'zod';

const page = z.coerce.number().int().min(1).default(1);

export const listArticlesQuery = z.object({
  q: z.string().trim().min(1).max(100).refine((v) => !v.includes('\u0000'), 'Invalid text').optional(),
  category: z.string().trim().min(1).max(120).optional(),   // category slug
  page,
  limit: z.coerce.number().int().min(1).max(50).default(9),
});
export type ListArticlesQuery = z.infer<typeof listArticlesQuery>;

export const slugParam = z.string().trim().min(1).max(200);
export const uuidParam = z.uuid();

/** ?w=<pixels> asks for a smaller copy; ?v=<cover_v> only makes the URL change when the cover changes. */
export const coverQuery = z.object({ w: z.coerce.number().int().min(64).max(1600).optional(), v: z.string().max(40).optional() });
export type CoverQuery = z.infer<typeof coverQuery>;

// ---- admin ----
export const adminListArticlesQuery = z.object({
  q: z.string().trim().min(1).max(100).refine((v) => !v.includes('\u0000'), 'Invalid text').optional(),
  status: z.enum(['draft', 'published']).optional(),
  page,
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type AdminListArticlesQuery = z.infer<typeof adminListArticlesQuery>;

const fields = {
  title: z.string().trim().min(3).max(200),
  summary: z.string().trim().max(400).nullable().optional(),
  content: z.string().max(300_000),
  category_id: z.uuid().nullable().optional(),
  slug: z.string().trim().max(120).optional(),   // empty/omitted = made from the title
  status: z.enum(['draft', 'published']),
};
export const createArticleSchema = z.object(fields);
export type CreateArticleDto = z.infer<typeof createArticleSchema>;
export const updateArticleSchema = z.object(fields).partial().refine((v) => Object.keys(v).length > 0, 'Nothing to change');
export type UpdateArticleDto = z.infer<typeof updateArticleSchema>;

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().max(120).optional(),
  sort_order: z.number().int().min(0).max(1000).optional(),
});
export type CategoryDto = z.infer<typeof categorySchema>;
export const updateCategorySchema = categorySchema.partial().refine((v) => Object.keys(v).length > 0, 'Nothing to change');
export type UpdateCategoryDto = z.infer<typeof updateCategorySchema>;
