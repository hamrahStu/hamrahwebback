import { isOpenApplication, MAX_DOCUMENTS_PER_APPLICATION, MAX_OPEN_APPLICATIONS, studentCanDelete } from './application-status.js';

describe('application limits', () => {
  it('uses the agreed numbers', () => {
    expect(MAX_OPEN_APPLICATIONS).toBe(5);
    expect(MAX_DOCUMENTS_PER_APPLICATION).toBe(7);
  });
  it('rejected and completed applications are not "open"', () => {
    for (const s of ['draft', 'submitted', 'in_review', 'documents_required', 'approved'] as const) expect(isOpenApplication(s)).toBe(true);
    for (const s of ['rejected', 'completed'] as const) expect(isOpenApplication(s)).toBe(false);
  });
  it('only a draft can be deleted by the student', () => {
    expect(studentCanDelete('draft')).toBe(true);
    for (const s of ['submitted', 'in_review', 'documents_required', 'approved', 'rejected', 'completed'] as const) expect(studentCanDelete(s)).toBe(false);
  });
});
