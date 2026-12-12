import type { Credential } from "../types";
import { lruRemovals, PromiseCache } from "@volum/shared/cache";
import { isConnectionError, requestMediaResponse, type MediaResponse } from "./transport";

const DATABASE_NAME = "volum-companion-media-cache";
const STORE_NAME = "media";
// Sizes and access times live apart from the payloads, so pruning and stats never load media bytes.
const META_STORE_NAME = "media-meta";
const DATABASE_VERSION = 2;
const MAX_CACHE_BYTES = 96 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 192;

interface CachedMediaEntry {
  key: string;
  serverId: string;
  path: string;
  etag: string;
  contentType: string;
  bytes?: ArrayBuffer;
  blob?: Blob;
  byteSize: number;
  lastAccessedAt: number;
}

interface CachedMediaMeta {
  key: string;
  serverId: string;
  etag?: string;
  byteSize: number;
  lastAccessedAt: number;
}

function entryMeta(entry: CachedMediaEntry, lastAccessedAt = entry.lastAccessedAt): CachedMediaMeta {
  return { key: entry.key, serverId: entry.serverId, etag: entry.etag, byteSize: entry.byteSize, lastAccessedAt };
}

export type MediaFetcher = (
  credential: Credential,
  path: string,
  ifNoneMatch?: string,
) => Promise<MediaResponse>;

interface MediaData {
  bytes: ArrayBuffer;
  contentType: string;
}

const inFlight = new Map<string, Promise<MediaData>>();
const viewerPayloads = new PromiseCache<ArrayBuffer>(3, {
  maximumBytes: 32 * 1024 * 1024,
  byteSize: (buffer) => buffer.byteLength,
});
const cacheGenerations = new Map<string, number>();
const mutationQueues = new Map<string, Promise<void>>();

function cacheGeneration(serverId: string) {
  return cacheGenerations.get(serverId) ?? 0;
}

function queueCacheMutation(
  serverId: string,
  expectedGeneration: number | undefined,
  mutation: () => Promise<void>,
) {
  const previous = mutationQueues.get(serverId)?.catch(() => undefined) ?? Promise.resolve();
  const queued = previous.then(async () => {
    if (expectedGeneration !== undefined && cacheGeneration(serverId) !== expectedGeneration) return;
    await mutation();
  });
  mutationQueues.set(serverId, queued);
  return queued.finally(() => {
    if (mutationQueues.get(serverId) === queued) mutationQueues.delete(serverId);
  });
}

function cacheKey(serverId: string, path: string) {
  return `${serverId}:${path}`;
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "key" });
        store.createIndex("serverId", "serverId");
      }
      if (!db.objectStoreNames.contains(META_STORE_NAME)) {
        const meta = db.createObjectStore(META_STORE_NAME, { keyPath: "key" });
        const cursor = request.transaction!.objectStore(STORE_NAME).openCursor();
        cursor.onsuccess = () => {
          if (!cursor.result) return;
          meta.put(entryMeta(cursor.result.value as CachedMediaEntry));
          cursor.result.continue();
        };
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Media cache is unavailable."));
  });
}

async function transaction<T>(
  mode: IDBTransactionMode,
  run: (media: IDBObjectStore, meta: IDBObjectStore) => IDBRequest<T> | void,
) {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction([STORE_NAME, META_STORE_NAME], mode);
    const request = run(tx.objectStore(STORE_NAME), tx.objectStore(META_STORE_NAME));
    let result!: T;
    if (request) request.onsuccess = () => { result = request.result; };
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onerror = () => { db.close(); reject(tx.error ?? new Error("Media cache could not be updated.")); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Media cache could not be updated.")); };
  });
}

function getCachedMedia(serverId: string, path: string) {
  return transaction<CachedMediaEntry | undefined>("readonly", (media) => media.get(cacheKey(serverId, path)));
}

function allCachedMeta() {
  return transaction<CachedMediaMeta[]>("readonly", (_media, meta) => meta.getAll());
}

function putEntry(entry: CachedMediaEntry) {
  return transaction<void>("readwrite", (media, meta) => {
    media.put(entry);
    meta.put(entryMeta(entry));
  });
}

async function putCachedMedia(entry: CachedMediaEntry, generation: number) {
  await queueCacheMutation(entry.serverId, generation, () => putEntry(entry));
}

async function touchCachedMedia(entry: CachedMediaEntry, generation: number) {
  await queueCacheMutation(entry.serverId, generation, () =>
    transaction<void>("readwrite", (_media, meta) => {
      const request = meta.get(entry.key);
      request.onsuccess = () => {
        const current = request.result as CachedMediaMeta | undefined;
        if (!current || (current.etag != null && current.etag !== entry.etag)) return;
        meta.put({ ...current, lastAccessedAt: Date.now() });
      };
    }));
}

async function deleteEntries(keys: string[]) {
  if (!keys.length) return;
  await transaction<void>("readwrite", (media, meta) => {
    keys.forEach((key) => {
      media.delete(key);
      meta.delete(key);
    });
  });
}

export async function pruneMediaCache(
  maximumBytes = MAX_CACHE_BYTES,
  maximumEntries = MAX_CACHE_ENTRIES,
) {
  const entries = await allCachedMeta();
  const removedEntries = lruRemovals(entries, maximumBytes, maximumEntries);
  const removedBytes = removedEntries.reduce((total, entry) => total + entry.byteSize, 0);
  const byteSize = entries.reduce((total, entry) => total + entry.byteSize, 0) - removedBytes;
  const count = entries.length - removedEntries.length;
  const grouped = new Map<string, string[]>();
  for (const { serverId, key } of removedEntries) {
    const keys = grouped.get(serverId);
    if (keys) keys.push(key);
    else grouped.set(serverId, [key]);
  }
  await Promise.all([...grouped].map(([serverId, keys]) =>
    queueCacheMutation(serverId, cacheGeneration(serverId), () => deleteEntries(keys))
  ));
  return { byteSize, count, removed: removedEntries.length };
}

function mediaBlob({ bytes, contentType }: MediaData) {
  return new Blob([bytes], { type: contentType });
}

async function cachedEntryData(entry: CachedMediaEntry, fallbackContentType: string, generation: number): Promise<MediaData> {
  if (entry.bytes instanceof ArrayBuffer) {
    return { bytes: entry.bytes, contentType: entry.contentType || fallbackContentType };
  }
  if (entry.blob instanceof Blob) {
    const bytes = await entry.blob.arrayBuffer();
    await queueCacheMutation(entry.serverId, generation, async () => {
      const current = await getCachedMedia(entry.serverId, entry.path);
      if (!current || current.etag !== entry.etag || current.bytes instanceof ArrayBuffer) return;
      await putEntry({
        ...current,
        bytes,
        blob: undefined,
        byteSize: bytes.byteLength,
        lastAccessedAt: Date.now(),
      });
    }).catch(() => undefined);
    return { bytes, contentType: entry.contentType || entry.blob.type || fallbackContentType };
  }
  throw new Error("Cached media is unreadable.");
}

function responseEntry(credential: Credential, path: string, response: MediaResponse, fallbackContentType: string): CachedMediaEntry {
  const bytes = response.bytes;
  return {
    key: cacheKey(credential.serverId, path),
    serverId: credential.serverId,
    path,
    etag: response.etag ?? "",
    contentType: response.contentType || fallbackContentType,
    bytes,
    byteSize: bytes.byteLength,
    lastAccessedAt: Date.now(),
  };
}

async function loadCachedMedia(
  credential: Credential,
  path: string,
  fallbackContentType: string,
  fetcher: MediaFetcher,
  previous?: { cached?: CachedMediaEntry; generation: number },
) {
  const generation = previous?.generation ?? cacheGeneration(credential.serverId);
  const cached = previous ? previous.cached : await getCachedMedia(credential.serverId, path).catch(() => undefined);
  try {
    const response = await fetcher(credential, path, cached?.etag);
    if (response.status === 304) {
      if (!cached) throw new Error("Volum Desktop returned an invalid cached media response.");
      await touchCachedMedia(cached, generation).catch(() => undefined);
      return cachedEntryData(cached, fallbackContentType, generation);
    }
    if (response.etag) {
      const entry = responseEntry(credential, path, response, fallbackContentType);
      try {
        await putCachedMedia(entry, generation);
        await pruneMediaCache();
      } catch {
        // The transient cache is opportunistic and must never block media rendering.
      }
    }
    return { bytes: response.bytes, contentType: response.contentType || fallbackContentType };
  } catch (reason) {
    if (cached && isConnectionError(reason)) {
      await touchCachedMedia(cached, generation).catch(() => undefined);
      return cachedEntryData(cached, fallbackContentType, generation);
    }
    throw reason;
  }
}

function requestCachedData(
  credential: Credential,
  path: string,
  fallbackContentType = "application/octet-stream",
  fetcher: MediaFetcher = requestMediaResponse,
  previous?: { cached?: CachedMediaEntry; generation: number },
) {
  const key = cacheKey(credential.serverId, path);
  const active = inFlight.get(key);
  if (active) return active;
  let request: Promise<MediaData>;
  request = loadCachedMedia(credential, path, fallbackContentType, fetcher, previous)
    .finally(() => {
      if (inFlight.get(key) === request) inFlight.delete(key);
    });
  inFlight.set(key, request);
  return request;
}

export function requestCachedBlob(
  credential: Credential,
  path: string,
  fallbackContentType = "application/octet-stream",
  fetcher: MediaFetcher = requestMediaResponse,
) {
  return requestCachedData(credential, path, fallbackContentType, fetcher).then(mediaBlob);
}

export async function requestCachedMedia(
  credential: Credential,
  path: string,
  fallbackContentType = "image/png",
  fetcher: MediaFetcher = requestMediaResponse,
) {
  const generation = cacheGeneration(credential.serverId);
  const cached = await getCachedMedia(credential.serverId, path).catch(() => undefined);
  if (cached) {
    try {
      const blob = mediaBlob(await cachedEntryData(cached, fallbackContentType, generation));
      void requestCachedData(credential, path, fallbackContentType, fetcher, { cached, generation }).catch(() => undefined);
      return URL.createObjectURL(blob);
    } catch {
      await queueCacheMutation(credential.serverId, generation, async () => {
        const current = await getCachedMedia(credential.serverId, path);
        if (current?.etag === cached.etag) await deleteEntries([cached.key]);
      }).catch(() => undefined);
    }
  }
  const data = await requestCachedData(credential, path, fallbackContentType, fetcher, { generation });
  return URL.createObjectURL(mediaBlob(data));
}

export async function requestFreshMedia(
  credential: Credential,
  path: string,
  fallbackContentType = "image/png",
  fetcher: MediaFetcher = requestMediaResponse,
) {
  const generation = cacheGeneration(credential.serverId);
  await queueCacheMutation(credential.serverId, generation, () => deleteEntries([cacheKey(credential.serverId, path)])).catch(() => undefined);
  const response = await fetcher(credential, path);
  if (response.status !== 200) throw new Error("Volum Desktop returned an invalid fresh media response.");
  const entry = responseEntry(credential, path, response, fallbackContentType);
  if (response.etag) {
    try {
      await putCachedMedia(entry, generation);
      await pruneMediaCache();
    } catch {
      // A fresh response can still be displayed when the opportunistic cache is unavailable.
    }
  }
  return URL.createObjectURL(new Blob([response.bytes], { type: entry.contentType }));
}

export function requestCachedBinary(credential: Credential, path: string, revision: string, fetcher: MediaFetcher = requestMediaResponse) {
  const key = `${cacheKey(credential.serverId, path)}:${revision}`;
  return viewerPayloads.get(key, async () => {
    const data = await loadCachedMedia(credential, path, "application/octet-stream", fetcher);
    return data.bytes;
  });
}

export async function clearMediaCache(serverId: string) {
  cacheGenerations.set(serverId, cacheGeneration(serverId) + 1);
  const prefix = `${serverId}:`;
  viewerPayloads.clear(prefix);
  for (const key of inFlight.keys()) {
    if (key.startsWith(prefix)) inFlight.delete(key);
  }
  await queueCacheMutation(serverId, undefined, async () => {
    const entries = await allCachedMeta();
    await deleteEntries(entries.filter((entry) => entry.serverId === serverId).map((entry) => entry.key));
  });
}

export async function mediaCacheStats(serverId?: string) {
  const entries = await allCachedMeta();
  const selected = serverId ? entries.filter((entry) => entry.serverId === serverId) : entries;
  return {
    count: selected.length,
    byteSize: selected.reduce((total, entry) => total + entry.byteSize, 0),
  };
}
