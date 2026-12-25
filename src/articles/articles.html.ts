import sanitizeHtml from 'sanitize-html';

/**
 * Article bodies are HTML written in the admin editor. They are cleaned here, when saved, so what is
 * stored (and later shown on the public page) can only contain simple text formatting: headings,
 * paragraphs, bold/italic, lists, quotes, tables and links. No scripts, styles, images, iframes or classes.
 */
export function cleanArticleHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ['h2', 'h3', 'h4', 'p', 'br', 'hr', 'strong', 'em', 'u', 's', 'blockquote', 'ul', 'ol', 'li', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    allowedAttributes: { a: ['href', 'title', 'target', 'rel'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'] },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowProtocolRelative: false,
    transformTags: {
      b: 'strong',
      i: 'em',
      h1: 'h2',
      div: 'p',
      a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer' } }),
    },
  });
}

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();

export const isBlankHtml = (html: string) => text(html) === '';

/** Minutes to read: about 200 words a minute, never less than 1. */
export function readingMinutes(html: string): number {
  const words = text(html).split(' ').filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

/** A readable address from a title. Persian letters are kept (browsers show them as written). */
export function slugify(input: string): string {
  const slug = input
    .normalize('NFKC')
    .replace(/[\u200c\u200f\u200e]/g, '-')       // half-space and direction marks
    .replace(/[\u064b-\u065f\u0670]/g, '')       // Arabic vowel marks
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
    .replace(/-$/g, '');
  return slug;
}
