import { z } from 'zod';
import { DOCUMENT_TYPES } from '../applications/applications.schemas.js';
import { APPLICATION_STATUSES } from '../common/application-status.js';

const page = z.coerce.number().int().min(1).default(1);
const limit = z.coerce.number().int().min(1).max(100).default(20);

export const listApplicationsSchema = z.object({
  page, limit,
  status: z.enum(APPLICATION_STATUSES).optional(),
  program_id: z.coerce.number().int().optional(),
  institution_id: z.coerce.number().int().optional(),
});
export type ListApplicationsQuery = z.infer<typeof listApplicationsSchema>;

/** Statuses an admin can set (draft/submitted belong to the student's actions). */
export const changeStatusSchema = z.object({
  status: z.enum(['in_review', 'documents_required', 'approved', 'rejected', 'completed']),
  /** Shown to the student in the status history. */
  note: z.string().trim().min(1).max(1000).optional(),
});
export type ChangeStatusDto = z.infer<typeof changeStatusSchema>;

export const addNoteSchema = z.object({ body: z.string().trim().min(1).max(5000) });

export const documentRequestSchema = z.object({
  document_type: z.enum(DOCUMENT_TYPES),
  message: z.string().trim().min(1).max(1000).optional(),
});
export type DocumentRequestDto = z.infer<typeof documentRequestSchema>;

export const reviewDocumentSchema = z
  .object({
    status: z.enum(['accepted', 'rejected']),
    review_comment: z.string().trim().min(1).max(1000).optional(),
  })
  .refine((v) => v.status !== 'rejected' || !!v.review_comment, {
    message: 'A comment is required when rejecting a document',
    path: ['review_comment'],
  });
export type ReviewDocumentDto = z.infer<typeof reviewDocumentSchema>;

export const listStudentsSchema = z.object({
  page, limit,
  /** Text contained in the student's name. */
  q: z.string().trim().min(1).max(100).optional(),
});
export type ListStudentsQuery = z.infer<typeof listStudentsSchema>;
