const cache = new Map<string, { data: any; timestamp: number }>();
const CACHE_TTL = 30000; // 30 seconds client-side cache TTL for instant <10ms renders

export const apiCache = {
  get<T>(key: string): T | null {
    const entry = cache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.timestamp > CACHE_TTL) {
      cache.delete(key);
      return null;
    }
    return entry.data as T;
  },

  set(key: string, data: any): void {
    cache.set(key, { data, timestamp: Date.now() });
  },

  delete(key: string): void {
    cache.delete(key);
  },

  clearByPrefix(prefix: string): void {
    for (const k of cache.keys()) {
      if (k.startsWith(prefix)) {
        cache.delete(k);
      }
    }
  },

  clear(): void {
    cache.clear();
  }
};
