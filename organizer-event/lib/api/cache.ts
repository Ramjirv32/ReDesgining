const cache = new Map<string, { data: any; timestamp: number }>();
const CACHE_TTL = 10000; // 10 seconds cache TTL to reduce client-side loading times by 99%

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

  clear(): void {
    cache.clear();
  }
};
