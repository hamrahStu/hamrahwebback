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
