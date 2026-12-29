import { cleanArticleHtml, isBlankHtml, readingMinutes, slugify } from './articles.html.js';

describe('cleanArticleHtml', () => {
  it('keeps simple formatting', () => {
    expect(cleanArticleHtml('<h2>عنوان</h2><p>متن <b>پررنگ</b> و <i>کج</i></p><ul><li>یک</li></ul>'))
      .toBe('<h2>عنوان</h2><p>متن <strong>پررنگ</strong> و <em>کج</em></p><ul><li>یک</li></ul>');
  });
  it('removes scripts, handlers, styles, images and iframes', () => {
    const out = cleanArticleHtml('<p onclick="x()" style="color:red" class="a">hi</p><script>alert(1)</script><img src=x onerror=alert(1)><iframe src="//evil"></iframe>');
    expect(out).toBe('<p>hi</p>');
  });
  it('drops javascript: links and makes real links safe', () => {
    const bad = cleanArticleHtml('<a href="javascript:alert(1)">bad</a>');
    expect(bad).not.toContain('javascript');
    expect(bad).not.toContain('href');
    const ok = cleanArticleHtml('<a href="https://example.com">ok</a>');
    expect(ok).toContain('href="https://example.com"');
    expect(ok).toContain('rel="noopener noreferrer"');
    expect(ok).toContain('target="_blank"');
  });
  it('turns editor divs into paragraphs', () => {
    expect(cleanArticleHtml('<div>a</div><div>b</div>')).toBe('<p>a</p><p>b</p>');
  });
});

describe('YouTube videos', () => {
  const player = (id: string) => `<div class="yt"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="ویدیو یوتیوب" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  it('keeps a YouTube player and rebuilds it as the privacy-friendly embed', () => {
    const out = cleanArticleHtml('<p>a</p><div class="yt x"><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1" width="900" onload="x()" style="a:b"></iframe></div>');
    expect(out).toContain('<div class="yt"><iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"');
    expect(out).not.toContain('autoplay');
    expect(out).not.toContain('onload');
    expect(out).not.toContain('width');
  });
  it('is stable when cleaned twice', () => {
    const once = cleanArticleHtml(player('dQw4w9WgXcQ'));
    expect(cleanArticleHtml(once)).toBe(once);
  });
  it('drops any other iframe and fake hosts', () => {
    for (const src of ['https://evil.com/embed/dQw4w9WgXcQ', 'https://youtube.com.evil.com/embed/dQw4w9WgXcQ', 'javascript:alert(1)', 'https://www.youtube.com/embed/short', '//evil.com/x', '']) {
      expect(cleanArticleHtml(`<div class="yt"><iframe src="${src}"></iframe></div>`)).not.toContain('<iframe');
    }
  });
  it('a div without the yt class stays a paragraph', () => {
    expect(cleanArticleHtml('<div class="other">x</div>')).toBe('<p>x</p>');
  });
  it('a body with only a video is not blank', () => {
    expect(isBlankHtml(player('dQw4w9WgXcQ'))).toBe(false);
  });
});

describe('helpers', () => {
  it('slugify keeps Persian letters and joins with dashes', () => {
    expect(slugify('راهنمای تحصیل در ترکیه!')).toBe('راهنمای-تحصیل-در-ترکیه');
    expect(slugify('  Study in Turkey: 2027  ')).toBe('study-in-turkey-2027');
    expect(slugify('!!!')).toBe('');
  });
  it('reading time is at least 1 minute', () => {
    expect(readingMinutes('<p>کوتاه</p>')).toBe(1);
    expect(readingMinutes(`<p>${'کلمه '.repeat(450)}</p>`)).toBe(3);
  });
  it('detects an empty body', () => {
    expect(isBlankHtml('<p>&nbsp;</p><p><br></p>')).toBe(true);
    expect(isBlankHtml('<p>x</p>')).toBe(false);
  });
});
