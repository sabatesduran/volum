import { PromiseCache } from "@volum/shared/cache";
import { api } from "./tauri/api";

const viewerPayloads = new PromiseCache<ArrayBuffer>(4, {
  maximumBytes: 128 * 1024 * 1024,
  byteSize: (buffer) => buffer.byteLength,
});

export function cachedViewerPayload(assetId: string, plateIndex?: number, revision = "") {
  const key = `${assetId}:${plateIndex ?? "all"}:${revision}`;
  return viewerPayloads.get(key, () => api.viewerMesh(assetId, plateIndex));
}

export function clearCachedViewerPayloads() {
  viewerPayloads.clear();
}
