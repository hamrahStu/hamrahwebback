import sanitizeHtml, { type Tag } from 'sanitize-html';

// A YouTube video is stored only as a link to the player, never as a file. The only iframe that is
// ever kept is https://www.youtube-nocookie.com/embed/<11-character id>, rebuilt by us from whatever was given.
const YT_ID = /^https?:\/\/(?:www\.|m\.)?(?:youtube(?:-nocookie)?\.com\/embed\/|youtu\.be\/)([\w-]{11})(?![\w-])/i;
const YT_CANON = /^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]{11}$/;

/**
 * Article bodies are HTML written in the admin editor. They are cleaned here, when saved, so what is
 * stored (and later shown on the public page) can only contain simple text formatting: headings,
 * paragraphs, bold/italic, lists, quotes, tables and links, plus YouTube players (div.yt > iframe).
 * No scripts, styles, images, other iframes or other classes.
 */
export function cleanArticleHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ['h2', 'h3', 'h4', 'p', 'br', 'hr', 'strong', 'em', 'u', 's', 'blockquote', 'ul', 'ol', 'li', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'div', 'iframe'],
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'],
      div: ['class'], iframe: ['src', 'title', 'allow', 'allowfullscreen', 'loading', 'referrerpolicy'],
    },
    allowedClasses: { div: ['yt'] },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedIframeHostnames: ['www.youtube-nocookie.com'],
    allowProtocolRelative: false,
    transformTags: {
      b: 'strong',
      i: 'em',
      h1: 'h2',
      div: (_tag, attribs): Tag =>
        attribs.class?.split(/\s+/).includes('yt') ? { tagName: 'div', attribs: { class: 'yt' } } : { tagName: 'p', attribs: {} },
      iframe: (_tag, attribs): Tag => {
        const id = YT_ID.exec(attribs.src ?? '')?.[1];
        const clean: Record<string, string> = id
          ? {
              src: `https://www.youtube-nocookie.com/embed/${id}`,
              title: 'ویدیو یوتیوب',
              allow: 'accelerometer; encrypted-media; picture-in-picture; fullscreen',
              allowfullscreen: '',
              loading: 'lazy',
              referrerpolicy: 'strict-origin-when-cross-origin',
            }
          : { src: '' };
        return { tagName: 'iframe', attribs: clean };
      },
      a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer' } }),
    },
    // Any iframe that is not a clean YouTube player is dropped.
    exclusiveFilter: (frame) => frame.tag === 'iframe' && !YT_CANON.test(frame.attribs.src ?? ''),
  });
}

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();

// A body that holds only a video still counts as written.
export const isBlankHtml = (html: string) => text(html) === '' && !/<iframe[\s>]/i.test(html);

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
