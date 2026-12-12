export interface CacheEntry {
  key: string;
  byteSize: number;
  lastAccessedAt: number;
}

export function lruRemovals<T extends CacheEntry>(
  entries: readonly T[],
  maximumBytes: number,
  maximumEntries: number,
): T[] {
  const ordered = [...entries].sort((left, right) =>
    left.lastAccessedAt - right.lastAccessedAt || left.key.localeCompare(right.key));
  let byteSize = ordered.reduce((total, entry) => total + entry.byteSize, 0);
  let count = ordered.length;
  const removals: T[] = [];
  for (const entry of ordered) {
    if (byteSize <= maximumBytes && count <= maximumEntries) break;
    removals.push(entry);
    byteSize -= entry.byteSize;
    count -= 1;
  }
  return removals;
}

export class PromiseCache<T> {
  private readonly values = new Map<string, { request: Promise<T>; bytes: number }>();

  constructor(
    private readonly maximumEntries: number,
    private readonly budget?: { maximumBytes: number; byteSize: (value: T) => number },
  ) {}

  get(key: string, loader: () => Promise<T>): Promise<T> {
    const cached = this.values.get(key);
    if (cached) {
      this.values.delete(key);
      this.values.set(key, cached);
      return cached.request;
    }
    const request: Promise<T> = loader().then((value) => {
      const entry = this.values.get(key);
      if (entry?.request === request && this.budget) {
        entry.bytes = this.budget.byteSize(value);
        if (entry.bytes > this.budget.maximumBytes) this.values.delete(key);
        else this.trimBytes(this.budget.maximumBytes);
      }
      return value;
    }).catch((error) => {
      if (this.values.get(key)?.request === request) this.values.delete(key);
      throw error;
    });
    this.values.set(key, { request, bytes: 0 });
    if (this.values.size > this.maximumEntries) this.values.delete(this.values.keys().next().value!);
    return request;
  }

  private trimBytes(maximumBytes: number) {
    let total = 0;
    for (const entry of this.values.values()) total += entry.bytes;
    for (const [key, entry] of this.values) {
      if (total <= maximumBytes) break;
      if (!entry.bytes) continue;
      this.values.delete(key);
      total -= entry.bytes;
    }
  }

  delete(key: string) {
    this.values.delete(key);
  }

  clear(prefix?: string) {
    if (!prefix) this.values.clear();
    else for (const key of this.values.keys()) {
      if (key.startsWith(prefix)) this.values.delete(key);
    }
  }
}
