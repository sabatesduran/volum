import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OfflineProjectSnapshot } from "../types";
const transport = vi.hoisted(() => ({
  requestJson: vi.fn(),
  requestBlob: vi.fn(),
  requestBinary: vi.fn(),
}));
vi.mock("./transport", async (importOriginal) => ({
  ...await importOriginal<typeof import("./transport")>(),
  requestJson: transport.requestJson,
  requestBlob: transport.requestBlob,
  requestBinary: transport.requestBinary,
}));
import {
  clearOfflineProjects,
  getOfflineProject,
  listOfflineLibrary,
  listOfflineManifests,
  listOfflineScopes,
  removeOfflineProject,
  removeOfflineScope,
  refreshOfflineLibrary,
  storeOfflineProject,
  syncOfflineScope,
} from "./offline";

const servers = new Set<string>();
const databaseName = "volum-companion-offline";

function snapshot(serverId: string, projectId: string, syncedAt: string): OfflineProjectSnapshot {
  servers.add(serverId);
  const revision = `${syncedAt}-revision`;
  return {
    manifest: {
      schemaVersion: 2,
      key: `${serverId}:${projectId}`,
      serverId,
      projectId,
      displayName: `Project ${projectId}`,
      revision,
      syncedAt,
      byteSize: 128,
      mediaCount: 1,
    },
    detail: {
      id: projectId,
      displayName: `Project ${projectId}`,
      folderId: "folder",
      folderName: "Folder",
      primaryExtension: "stl",
      favorite: false,
      addedAt: syncedAt,
      modifiedAt: syncedAt,
      missing: false,
      assetCount: 0,
      revision,
      notes: "",
      rootName: "Library",
      assets: [],
      collectionIds: [],
      tags: [],
    },
    documentation: {
      revision,
      photos: [],
      customValues: [],
      bomItems: [],
      assemblySteps: [],
    },
    photoThumbnails: [],
  };
}

afterEach(async () => {
  await Promise.all([...servers].map(clearOfflineProjects));
  servers.clear();
});

function deleteOfflineDatabase() {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(databaseName);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Offline database deletion was blocked."));
  });
}

function seedVersionOne(value: OfflineProjectSnapshot) {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("projects", { keyPath: "manifest.key" });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction("projects", "readwrite");
      const legacy = structuredClone(value) as unknown as { manifest: { schemaVersion?: number } };
      delete legacy.manifest.schemaVersion;
      transaction.objectStore("projects").put(legacy);
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
  });
}

function seedSnapshot(value: OfflineProjectSnapshot, version: 2 | 3 | 4) {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(databaseName, version);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("projects", { keyPath: "manifest.key" });
      if (version >= 3) request.result.createObjectStore("scopes", { keyPath: "key" });
      if (version >= 4) {
        request.result.createObjectStore("manifests", { keyPath: "key" }).createIndex("serverId", "serverId");
        request.result.createObjectStore("library", { keyPath: "manifest.key" }).createIndex("serverId", "manifest.serverId");
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction("projects", "readwrite");
      transaction.objectStore("projects").put(value);
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
  });
}

describe("offline project repository", () => {
  it("isolates manifests by paired Desktop and sorts newest first", async () => {
    await storeOfflineProject(snapshot("server-a", "older", "2026-01-01T10:00:00Z"));
    await storeOfflineProject(snapshot("server-b", "other", "2026-01-03T10:00:00Z"));
    await storeOfflineProject(snapshot("server-a", "newer", "2026-01-02T10:00:00Z"));

    const manifests = await listOfflineManifests("server-a");
    expect(manifests.map((manifest) => manifest.projectId)).toEqual(["newer", "older"]);
    expect(await getOfflineProject("server-b", "other")).toBeDefined();
  });

  it("removes one project without touching other snapshots", async () => {
    await storeOfflineProject(snapshot("server-a", "one", "2026-01-01T10:00:00Z"));
    await storeOfflineProject(snapshot("server-a", "two", "2026-01-02T10:00:00Z"));

    await removeOfflineProject("server-a", "one");

    expect(await getOfflineProject("server-a", "one")).toBeUndefined();
    expect(await getOfflineProject("server-a", "two")).toBeDefined();
    expect((await listOfflineLibrary("server-a")).map((item) => item.detail.id)).toEqual(["two"]);
    expect((await listOfflineManifests("server-a")).map((item) => item.projectId)).toEqual(["two"]);
  });

  it("clears only the unpaired Desktop cache", async () => {
    await storeOfflineProject(snapshot("server-a", "one", "2026-01-01T10:00:00Z"));
    await storeOfflineProject(snapshot("server-b", "two", "2026-01-02T10:00:00Z"));

    await clearOfflineProjects("server-a");

    expect(await listOfflineManifests("server-a")).toEqual([]);
    expect(await listOfflineManifests("server-b")).toHaveLength(1);
    expect(await listOfflineLibrary("server-a")).toEqual([]);
    expect(await listOfflineLibrary("server-b")).toHaveLength(1);
    expect(await getOfflineProject("server-a", "one")).toBeUndefined();
  });

  it("persists synced scope membership and library revision", async () => {
    servers.add("server-a");
    transport.requestJson.mockImplementation(async (_credential, path: string) => {
      if (path.includes("/api/v1/projects?")) {
        return { items: [{ id: "project-a", displayName: "Project A" }], nextCursor: undefined };
      }
      if (path.endsWith("/documentation")) return { revision: "project-revision", photos: [], customValues: [], bomItems: [], assemblySteps: [] };
      return {
        id: "project-a", displayName: "Project A", folderId: "folder", folderName: "Folder",
        primaryExtension: "stl", favorite: false, addedAt: "2026-01-01T00:00:00Z",
        modifiedAt: "2026-01-01T00:00:00Z", missing: false, assetCount: 0, revision: "project-revision",
        notes: "", rootName: "Library", assets: [], collectionIds: [], tags: [],
      };
    });
    transport.requestBlob.mockResolvedValue(new Blob([]));

    const scope = await syncOfflineScope(
      { serverId: "server-a", serverName: "Desktop", baseUrl: "https://desktop.example", deviceId: "device", token: "token" },
      { serverId: "server-a", kind: "collection", scopeId: "collection-a", label: "Collection A", params: "collectionId=collection-a" },
      "library-revision-2",
    );

    expect(scope.projectIds).toEqual(["project-a"]);
    expect(scope.libraryRevision).toBe("library-revision-2");
    expect(await listOfflineScopes("server-a")).toEqual([scope]);

    await removeOfflineScope(scope.key);
    expect(await listOfflineScopes("server-a")).toEqual([]);
    expect(await getOfflineProject("server-a", "project-a")).toBeDefined();
  });

  it("clears saved scopes together with that Desktop's project snapshots", async () => {
    servers.add("server-a");
    transport.requestJson.mockImplementation(async (_credential, path: string) => {
      if (path.includes("/api/v1/projects?")) return { items: [], nextCursor: undefined };
      throw new Error("Unexpected request");
    });
    await syncOfflineScope(
      { serverId: "server-a", serverName: "Desktop", baseUrl: "https://desktop.example", deviceId: "device", token: "token" },
      { serverId: "server-a", kind: "folder", scopeId: "folder-a", label: "Folder A", params: "folderId=folder-a" },
      "library-revision",
    );

    await clearOfflineProjects("server-a");

    expect(await listOfflineScopes("server-a")).toEqual([]);
  });

  it("rejects a snapshot whose key does not match its identities", async () => {
    const invalid = snapshot("server-a", "one", "2026-01-01T10:00:00Z");
    invalid.manifest.key = "server-a:other";
    await expect(storeOfflineProject(invalid)).rejects.toThrow("identity is invalid");
  });

  it("migrates version-one manifests when the cache opens", async () => {
    await deleteOfflineDatabase();
    const legacy = snapshot("server-a", "legacy", "2026-01-01T10:00:00Z");
    await seedVersionOne(legacy);

    const migrated = await getOfflineProject("server-a", "legacy");

    expect(migrated?.manifest.schemaVersion).toBe(2);
    expect(await listOfflineManifests("server-a")).toEqual([legacy.manifest]);
  });

  it.each([2, 3, 4] as const)("indexes version %i snapshots without loading saved meshes in library queries", async (version) => {
    await deleteOfflineDatabase();
    const legacy = snapshot("server-a", "saved", "2026-01-01T10:00:00Z");
    legacy.viewerMesh = new Uint8Array([5, 6, 7]).buffer;
    legacy.detail.assets.push({
      id: "secondary", filename: "hinge.stp", extension: "stp", byteSize: 24,
      missing: false, metadata: {}, modifiedAt: legacy.detail.modifiedAt, parseStatus: "ready", role: "source",
    });
    legacy.cover = new Blob(["cover"]);
    legacy.photoThumbnails = [{ photoId: "photo", blob: new Blob(["photo"]) }];
    await seedSnapshot(legacy, version);

    const manifests = await listOfflineManifests("server-a");

    expect(manifests).toEqual([legacy.manifest]);
    const [item] = await listOfflineLibrary("server-a");
    expect(item.detail.id).toBe("saved");
    expect(await item.cover?.text()).toBe("cover");
    expect(item).not.toHaveProperty("viewerMesh");
    expect(item).not.toHaveProperty("photoThumbnails");
    expect(item).not.toHaveProperty("documentation");
    expect(item.detail).not.toHaveProperty("assets");
    expect(item.detail.fileIndex).toEqual([{ filename: "hinge.stp", extension: "stp" }]);
    expect((await getOfflineProject("server-a", "saved"))?.viewerMesh).toEqual(legacy.viewerMesh);
    expect(await listOfflineScopes("server-a")).toEqual([]);
  });

  it("keeps both indexes and the saved project in sync when replacing a download", async () => {
    const project = snapshot("server-a", "one", "2026-01-01T10:00:00Z");
    await storeOfflineProject(project);
    project.manifest.displayName = project.detail.displayName = "Updated";
    await storeOfflineProject(project);
    expect(await listOfflineManifests("server-a")).toEqual([project.manifest]);
    expect((await listOfflineLibrary("server-a"))[0].detail.displayName).toBe("Updated");
    const broken = { ...project, manifest: { ...project.manifest, displayName: "Incomplete" }, invalid: () => {} };
    await expect(storeOfflineProject(broken)).rejects.toThrow();
    expect(await listOfflineManifests("server-a")).toEqual([project.manifest]);
    expect((await listOfflineLibrary("server-a"))[0].manifest.displayName).toBe("Updated");
    expect((await getOfflineProject("server-a", "one"))?.manifest).toEqual(project.manifest);
  });
});

describe("refreshing offline content", () => {
  const credential = { serverId: "nas", serverName: "NAS", baseUrl: "https://nas.example", deviceId: "phone", token: "token" };
  const selection = { serverId: "nas", kind: "folder" as const, scopeId: "parts", label: "Parts", params: "folderId=parts" };

  it("retries a failed selection at the same server revision", async () => {
    servers.add("nas");
    transport.requestJson.mockRejectedValueOnce(new Error("Server unavailable"));
    await expect(syncOfflineScope(credential, selection, "7")).rejects.toThrow("Server unavailable");
    expect((await listOfflineScopes("nas"))[0].libraryRevision).toBeUndefined();
    const project = snapshot("nas", "wheel", "2026-03-02T10:00:00Z");
    transport.requestJson.mockImplementation(async (_credential, path: string) => {
      if (path.includes("folderId=parts")) return { items: [project.detail] };
      return path.endsWith("/documentation") ? project.documentation : project.detail;
    });
    transport.requestBlob.mockResolvedValue(new Blob([]));
    expect(await refreshOfflineLibrary(credential, "7")).toBe(true);
    expect((await listOfflineScopes("nas"))[0]).toMatchObject({ libraryRevision: "7", error: undefined });
    expect((await getOfflineProject("nas", "wheel"))?.detail).toEqual(project.detail);
  });

  it("refreshes individual downloads and keeps the previous copy after a failed request", async () => {
    const original = snapshot("nas", "wheel", "2026-03-02T10:00:00Z");
    await storeOfflineProject(original);
    transport.requestJson.mockRejectedValueOnce(new Error("Disconnected")).mockResolvedValueOnce(original.documentation);
    expect(await refreshOfflineLibrary(credential, "8")).toBe(false);
    expect((await getOfflineProject("nas", "wheel"))?.detail).toEqual(original.detail);
    const changed = { ...original.detail, notes: "Updated from laptop", revision: "9" };
    transport.requestJson.mockResolvedValueOnce(changed).mockResolvedValueOnce({ ...original.documentation, revision: "9" });
    transport.requestBlob.mockResolvedValue(new Blob([]));
    expect(await refreshOfflineLibrary(credential, "9")).toBe(true);
    expect((await getOfflineProject("nas", "wheel"))?.detail.notes).toBe(changed.notes);
  });

  it("does not restore copies when unpairing while a refresh is in flight", async () => {
    const project = snapshot("nas", "wheel", "2026-03-02T10:00:00Z");
    await storeOfflineProject(project);
    let resolve!: (value: unknown) => void;
    const pending = new Promise((done) => { resolve = done; });
    transport.requestJson.mockClear().mockReturnValueOnce(pending).mockResolvedValueOnce(project.documentation);
    const refresh = refreshOfflineLibrary(credential, "10");
    await vi.waitFor(() => expect(transport.requestJson).toHaveBeenCalledTimes(2));
    await clearOfflineProjects("nas");
    resolve({ ...project.detail, revision: "10" });
    await refresh;
    expect(await listOfflineManifests("nas")).toEqual([]);
  });
});
