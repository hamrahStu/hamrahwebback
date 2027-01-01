import { SwrCache } from './swr-cache.js';

describe('SwrCache', () => {
  afterEach(() => vi.useRealTimers());

  it('serves an expired value at once and refreshes in the background', async () => {
    vi.useFakeTimers();
    const c = new SwrCache<number>(1000);
    let n = 0;
    const load = async () => ++n;
    expect(await c.get('k', load)).toBe(1);
    vi.advanceTimersByTime(1500);
    expect(await c.get('k', load)).toBe(1); // stale, refresh started
    await vi.advanceTimersByTimeAsync(0);
    expect(await c.get('k', load)).toBe(2);
  });

  it('never serves a "must be fresh" value stale', async () => {
    vi.useFakeTimers();
    const c = new SwrCache<string>(1000);
    let role = 'admin';
    const load = async () => role;
    const strict = (v: string) => v === 'admin';
    expect(await c.get('u', load, strict)).toBe('admin');
    role = 'student';
    vi.advanceTimersByTime(1500);
    expect(await c.get('u', load, strict)).toBe('student'); // demoted: seen at the first request
  });
});
