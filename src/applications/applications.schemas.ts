import { z } from 'zod';

export const DOCUMENT_TYPES = ['passport', 'diploma', 'transcript', 'language_certificate', 'photo', 'other'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const createApplicationSchema = z.object({
  program_id: z.number().int().positive(),
  /** Defaults to the first term that is open ("Available") for the program. */
  academic_term: z.string().trim().min(1).max(60).optional(),
});
export type CreateApplicationDto = z.infer<typeof createApplicationSchema>;

export const updateApplicationSchema = z
  .object({
    current_step: z.number().int().min(1).max(6).optional(),
    academic_term: z.string().trim().min(1).max(60).optional(),
  })
  .refine((v) => v.current_step !== undefined || v.academic_term !== undefined, 'Nothing to update');
export type UpdateApplicationDto = z.infer<typeof updateApplicationSchema>;

export const uploadDocumentSchema = z.object({ type: z.enum(DOCUMENT_TYPES) });

export const uuidParam = z.uuid();

/** ?inline=true gives a link that opens the file in the browser instead of downloading it. */
export const downloadQuery = z.object({ inline: z.stringbool().default(false) });
export type DownloadQuery = z.infer<typeof downloadQuery>;
