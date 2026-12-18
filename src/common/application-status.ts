export const APPLICATION_STATUSES = [
  'draft', 'submitted', 'in_review', 'documents_required', 'approved', 'rejected', 'completed',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Statuses an admin may move an application to, from each current status. */
const ADMIN_TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  draft: [],
  // "approved" is allowed from every working status: the consultant decides whether all the
  // documents are needed, so approval is never blocked by missing documents.
  submitted: ['in_review', 'documents_required', 'approved', 'rejected'],
  in_review: ['documents_required', 'approved', 'rejected'],
  documents_required: ['in_review', 'approved', 'rejected'],
  approved: ['completed', 'in_review'],
  rejected: ['in_review', 'approved'],
  completed: [],
};

export function canAdminMove(from: ApplicationStatus, to: ApplicationStatus): boolean {
  return ADMIN_TRANSITIONS[from].includes(to);
}

/** While the student may still add or remove documents. */
export function studentCanEditDocuments(status: ApplicationStatus): boolean {
  return status === 'draft' || status === 'documents_required';
}

/** Persian labels: the site is Persian, and these texts are shown to students (notifications, history). */
export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  draft: 'پیش‌نویس',
  submitted: 'ارسال‌شده',
  in_review: 'در حال بررسی',
  documents_required: 'نیازمند مدارک',
  approved: 'تأیید شده',
  rejected: 'رد شده',
  completed: 'تکمیل شده',
};

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  passport: 'پاسپورت',
  diploma: 'دیپلم',
  transcript: 'ریز نمرات',
  language_certificate: 'مدرک زبان',
  photo: 'عکس',
  other: 'سایر',
};
