import { describe, expect, it } from "vitest";
import { lruRemovals, PromiseCache } from "./cache";

describe("cache policies", () => {
  it("evicts oldest entries until both limits are satisfied", () => {
    const entries = [
      { key: "new", byteSize: 7, lastAccessedAt: 3 },
      { key: "old", byteSize: 5, lastAccessedAt: 1 },
      { key: "middle", byteSize: 6, lastAccessedAt: 2 },
    ];
    expect(lruRemovals(entries, 10, 2).map((entry) => entry.key)).toEqual(["old", "middle"]);
  });

  it("deduplicates in-flight work", async () => {
    const cache = new PromiseCache<number>(2);
    let calls = 0;
    const loader = async () => ++calls;
    expect(await Promise.all([cache.get("a", loader), cache.get("a", loader)])).toEqual([1, 1]);
    expect(calls).toBe(1);
  });

  it("evicts least recently used values by byte size and skips oversized values", async () => {
    const cache = new PromiseCache<number>(4, { maximumBytes: 10, byteSize: (value) => value });
    await cache.get("a", async () => 4);
    await cache.get("b", async () => 4);
    expect(await cache.get("a", async () => 0)).toBe(4);
    await cache.get("c", async () => 5);
    expect(await cache.get("b", async () => 0)).toBe(0);
    expect(await cache.get("huge", async () => 11)).toBe(11);
    expect(await cache.get("huge", async () => 0)).toBe(0);
    expect(await cache.get("a", async () => 0)).toBe(4);
    expect(await cache.get("c", async () => 0)).toBe(5);
  });

  it("ignores late results after eviction or clearing a server", async () => {
    const cache = new PromiseCache<number>(2, { maximumBytes: 10, byteSize: (value) => value });
    let finish!: (value: number) => void;
    const late = cache.get("nas:a", () => new Promise((resolve) => { finish = resolve; }));
    await cache.get("other:b", async () => 4);
    cache.clear("nas:");
    await cache.get("nas:a", async () => 3);
    finish(11);
    await late;
    expect(await cache.get("nas:a", async () => 0)).toBe(3);
    expect(await cache.get("other:b", async () => 0)).toBe(4);
    await cache.get("new", async () => 1);
    expect(await cache.get("nas:a", async () => 0)).toBe(0);
  });
});
