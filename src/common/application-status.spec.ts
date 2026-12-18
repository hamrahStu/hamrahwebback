import { canAdminMove, studentCanEditDocuments } from './application-status.js';
import { displayName, sniffFile } from './files.js';

describe('application status rules', () => {
  it('allows the intended admin moves', () => {
    expect(canAdminMove('submitted', 'in_review')).toBe(true);
    expect(canAdminMove('in_review', 'approved')).toBe(true);
    expect(canAdminMove('approved', 'completed')).toBe(true);
    expect(canAdminMove('rejected', 'in_review')).toBe(true);
  });
  it('lets an admin approve without waiting for every document', () => {
    expect(canAdminMove('submitted', 'approved')).toBe(true);
    expect(canAdminMove('documents_required', 'approved')).toBe(true);
    expect(canAdminMove('rejected', 'approved')).toBe(true);
  });
  it('blocks anything touching drafts or finished applications', () => {
    expect(canAdminMove('draft', 'approved')).toBe(false);
    expect(canAdminMove('completed', 'approved')).toBe(false);
    expect(canAdminMove('draft', 'in_review')).toBe(false);
    expect(canAdminMove('completed', 'in_review')).toBe(false);
    expect(canAdminMove('in_review', 'in_review')).toBe(false);
  });
  it('lets students change documents only on drafts and when documents are required', () => {
    expect(studentCanEditDocuments('draft')).toBe(true);
    expect(studentCanEditDocuments('documents_required')).toBe(true);
    expect(studentCanEditDocuments('in_review')).toBe(false);
    expect(studentCanEditDocuments('approved')).toBe(false);
  });
});

describe('file checks', () => {
  const pad = (head: number[]) => Buffer.concat([Buffer.from(head), Buffer.alloc(20)]);
  it('recognises real PDF, JPEG, PNG and WEBP content', () => {
    expect(sniffFile(Buffer.from('%PDF-1.7 ......'))?.ext).toBe('pdf');
    expect(sniffFile(pad([0xff, 0xd8, 0xff, 0xe0]))?.ext).toBe('jpg');
    expect(sniffFile(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.ext).toBe('png');
    expect(sniffFile(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(8)]))?.ext).toBe('webp');
  });
  it('rejects disguised files', () => {
    expect(sniffFile(Buffer.from('<script>alert(1)</script> padding'))).toBeNull();
    expect(sniffFile(Buffer.from('MZ\x90\x00 executable bytes here'))).toBeNull();
    expect(sniffFile(Buffer.alloc(4))).toBeNull();
  });
  it('sanitises the display name', () => {
    expect(displayName('../../etc/passwd')).toBe('passwd');
    expect(displayName('C:\\Users\\x\\scan<1>.pdf')).toBe('scan1.pdf');
    expect(displayName('')).toBe('file');
    expect(displayName('a'.repeat(300))).toHaveLength(120);
  });
});
