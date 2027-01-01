export interface SniffedFile {
  mime: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'pdf' | 'jpg' | 'png' | 'webp';
}

/** Identify an upload by its first bytes (never trust the client's mimetype or file name). */
export function sniffFile(b: Buffer): SniffedFile | null {
  if (b.length < 12) return null;
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

/** File name kept only for display: no path parts, no control characters, bounded length. */
export function displayName(original: string): string {
  const base = original.split(/[\\/]/).pop() ?? 'file';
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').trim();
  return (cleaned || 'file').slice(0, 120);
}

/**
 * A readable, storage-safe label for a student's folder: latin letters/digits only ("shiva-sadeghi").
 * Names in other alphabets give an empty string (the caller then uses the e-mail name instead).
 */
export function folderLabel(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[^ -~]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/g, '');
}

/**
 * Is this storage path inside the folder of this student's application?
 * Accepted shapes: "<student id>/<application id>/file" (older files) and
 * "<label>__<student id>/<application id>/file" (readable folders). The ids decide, the label is only for people.
 */
export function isOwnPath(path: string, studentId: string, applicationId: string): boolean {
  if (path.startsWith(`${studentId}/${applicationId}/`)) return true;
  const [folder, app, file, ...rest] = path.split('/');
  return !!file && rest.length === 0 && app === applicationId && /^[a-z0-9-]{1,30}__/.test(folder ?? '') && folder!.endsWith(`__${studentId}`);
}
