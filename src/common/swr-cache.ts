/**
 * Small in-memory cache with "stale-while-revalidate": a fresh value is returned at once; an expired
 * value is ALSO returned at once while a refresh runs in the background, so nobody waits for the slow
 * database query except the very first caller. Concurrent callers share one running query.
 * One instance of the backend = one cache (fine for a single Render instance; each instance keeps its own).
 */
export class SwrCache<T> {
  private readonly items = new Map<string, { at: number; value: T }>();
  private readonly running = new Map<string, Promise<T>>();

  constructor(private readonly ttlMs: number, private readonly maxEntries = 500) {}

  /**
   * `mustBeFresh(value)` true = never serve this value stale: once it is older than the TTL the caller waits for
   * a new load (used for admin roles, so a demoted or deleted admin is stopped at the first request).
   */
  async get(key: string, load: () => Promise<T>, mustBeFresh?: (value: T) => boolean): Promise<T> {
    const hit = this.items.get(key);
    if (hit) {
      if (Date.now() - hit.at >= this.ttlMs) {
        if (mustBeFresh?.(hit.value)) return this.refresh(key, load);
        void this.refresh(key, load).catch(() => undefined);
      }
      return hit.value;
    }
    return this.refresh(key, load);
  }

  private refresh(key: string, load: () => Promise<T>): Promise<T> {
    let p = this.running.get(key);
    if (!p) {
      p = load()
        .then((value) => {
          if (this.items.size >= this.maxEntries) this.items.delete(this.items.keys().next().value as string);
          this.items.set(key, { at: Date.now(), value });
          return value;
        })
        .finally(() => this.running.delete(key));
      this.running.set(key, p);
    }
    return p;
  }

  clear() {
    this.items.clear();
  }
}
