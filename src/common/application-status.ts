export const APPLICATION_STATUSES = [
  'draft', 'submitted', 'in_review', 'documents_required', 'approved', 'rejected', 'completed',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Statuses an admin may move an application to, from each current status. */
const ADMIN_TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  draft: [],
  submitted: ['in_review', 'documents_required', 'rejected'],
  in_review: ['documents_required', 'approved', 'rejected'],
  documents_required: ['in_review', 'rejected'],
  approved: ['completed', 'in_review'],
  rejected: ['in_review'],
  completed: [],
};

export function canAdminMove(from: ApplicationStatus, to: ApplicationStatus): boolean {
  return ADMIN_TRANSITIONS[from].includes(to);
}

/** While the student may still add or remove documents. */
export function studentCanEditDocuments(status: ApplicationStatus): boolean {
  return status === 'draft' || status === 'documents_required';
}

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  in_review: 'Under review',
  documents_required: 'Documents required',
  approved: 'Approved',
  rejected: 'Rejected',
  completed: 'Completed',
};
