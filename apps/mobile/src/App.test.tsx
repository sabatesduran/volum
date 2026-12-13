// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  cancel: vi.fn(),
  clearCredential: vi.fn(),
  clearMediaCache: vi.fn(),
  clearOfflineProjects: vi.fn(),
  refreshOfflineLibrary: vi.fn(),
  loadCredential: vi.fn(),
  open: vi.fn(),
  stageSelectedStl: vi.fn(),
  listOfflineManifests: vi.fn(),
  listOfflineLibrary: vi.fn(),
  pairWithDesktop: vi.fn(),
  prepareCredentialStore: vi.fn(),
  requestJson: vi.fn(),
  requestPermissions: vi.fn(),
  saveCredential: vi.fn(),
  scan: vi.fn(),
  verifyServerIdentity: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: mocks.open }));
vi.mock("./lib/localStl", () => ({
  takeOpenedStls: async () => [],
  stageSelectedStl: mocks.stageSelectedStl,
  previewLocalStl: async () => { throw new Error("Preview unavailable"); },
}));

vi.mock("@tauri-apps/plugin-barcode-scanner", () => ({
  cancel: mocks.cancel,
  Format: { QRCode: "QRCode" },
  requestPermissions: mocks.requestPermissions,
  scan: mocks.scan,
}));

vi.mock("./lib/credentials", () => ({
  clearCredential: mocks.clearCredential,
  loadCredential: mocks.loadCredential,
  prepareCredentialStore: mocks.prepareCredentialStore,
  saveCredential: mocks.saveCredential,
}));

vi.mock("./lib/offline", () => ({
  clearOfflineProjects: mocks.clearOfflineProjects,
  refreshOfflineLibrary: mocks.refreshOfflineLibrary,
  listOfflineManifests: mocks.listOfflineManifests,
  listOfflineLibrary: mocks.listOfflineLibrary,
}));

vi.mock("./lib/mediaCache", () => ({
  clearMediaCache: mocks.clearMediaCache,
}));

vi.mock("./lib/transport", async (importOriginal) => ({
  ...await importOriginal<typeof import("./lib/transport")>(),
  pairWithDesktop: mocks.pairWithDesktop,
  requestJson: mocks.requestJson,
  verifyServerIdentity: mocks.verifyServerIdentity,
}));

vi.mock("./features/project/ProjectMedia", () => ({
  ProjectImage: () => null,
}));

import { App, PairingScreen } from "./App";
import { CompanionError } from "./lib/transport";
import type { Credential, PairingPayload } from "./types";

const credential: Credential = {
  serverId: "server-1",
  serverName: "Workshop",
  baseUrl: "http://100.81.102.15:43821",
  deviceId: "device-1",
  token: "device-token",
};

const manifest = {
  schemaVersion: 2,
  key: "server-1:project-1",
  serverId: "server-1",
  projectId: "project-1",
  displayName: "Cached project",
  revision: "revision-1",
  syncedAt: "2026-01-01T00:00:00.000Z",
  byteSize: 128,
  mediaCount: 0,
};

const offlineSnapshot = {
  manifest,
  detail: {
    id: "project-1",
    displayName: "Cached project",
    folderId: "folder-1",
    folderName: "Workshop",
    primaryExtension: "stl",
    favorite: false,
    addedAt: "2026-01-01T00:00:00.000Z",
    modifiedAt: "2026-01-01T00:00:00.000Z",
    missing: false,
    assetCount: 1,
    revision: "revision-1",
    notes: "",
    rootName: "Library",
    assets: [],
    collectionIds: [],
    tags: [],
  },
  documentation: { revision: "revision-1", photos: [], customValues: [], bomItems: [], assemblySteps: [] },
  photoThumbnails: [],
};

function pairingPayload(transport: PairingPayload["transport"] = "tailscale-http"): PairingPayload {
  return {
    version: 1,
    serverId: "server-1",
    serverName: "Workshop",
    baseUrl: transport === "https" ? "https://volum.example.com" : transport === "private-http" ? "http://192.168.1.20:43821" : "http://100.81.102.15:43821",
    secret: "one-use-secret",
    expiresAt: "2999-01-01T00:00:00Z",
    transport,
  };
}

beforeEach(() => {
  mocks.cancel.mockReset().mockResolvedValue(undefined);
  mocks.clearCredential.mockReset().mockResolvedValue(undefined);
  mocks.clearMediaCache.mockReset().mockResolvedValue(undefined);
  mocks.refreshOfflineLibrary.mockReset().mockResolvedValue(true);
  mocks.clearOfflineProjects.mockReset().mockResolvedValue(undefined);
  mocks.loadCredential.mockReset().mockResolvedValue(undefined);
  mocks.open.mockReset().mockResolvedValue(null);
  mocks.stageSelectedStl.mockReset();
  mocks.listOfflineManifests.mockReset().mockResolvedValue([]);
  mocks.listOfflineLibrary.mockReset().mockResolvedValue([]);
  mocks.pairWithDesktop.mockReset().mockResolvedValue(credential);
  mocks.prepareCredentialStore.mockReset().mockResolvedValue(undefined);
  mocks.requestJson.mockReset().mockRejectedValue(new Error("Unexpected Companion request"));
  mocks.requestPermissions.mockReset().mockResolvedValue("granted");
  mocks.saveCredential.mockReset().mockResolvedValue(undefined);
  mocks.scan.mockReset().mockResolvedValue({ content: JSON.stringify(pairingPayload()) });
  mocks.verifyServerIdentity.mockReset().mockResolvedValue(credential.baseUrl);
});

afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("mobile pairing", () => {
  it("offers a working return action instead of a demo during local file pairing", () => {
    const onCancel = vi.fn();
    render(<PairingScreen onPaired={vi.fn()} onCancel={onCancel} />);
    expect(screen.queryByRole("button", { name: "Explore the demo library" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to 3D preview" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("connects a scanned Tailscale code without showing the review step", async () => {
    const onPaired = vi.fn();
    render(<PairingScreen onPaired={onPaired} onDemo={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Scan pairing code" }));

    await waitFor(() => expect(onPaired).toHaveBeenCalledWith(credential));
    expect(mocks.prepareCredentialStore).toHaveBeenCalledOnce();
    expect(mocks.pairWithDesktop).toHaveBeenCalledWith(pairingPayload());
    expect(mocks.prepareCredentialStore.mock.invocationCallOrder[0]).toBeLessThan(mocks.pairWithDesktop.mock.invocationCallOrder[0]);
    expect(screen.queryByRole("button", { name: "Verify and connect" })).toBeNull();
  });

  it("shows address review only after the automatic connection fails", async () => {
    mocks.pairWithDesktop.mockRejectedValueOnce(new Error("Could not reach the Volum server through the selected network."));
    render(<PairingScreen onPaired={vi.fn()} onDemo={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Scan pairing code" }));

    expect(await screen.findByRole("button", { name: "Verify and connect" })).toBeTruthy();
    expect((screen.getByLabelText("Server address") as HTMLInputElement).value).toBe("http://100.81.102.15:43821");
    expect(screen.getByRole("alert").textContent).toContain("Could not reach the Volum server through the selected network.");
  });

  it("keeps manual pairing on the review step", () => {
    render(<PairingScreen onPaired={vi.fn()} onDemo={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Enter pairing data manually" }));
    fireEvent.change(screen.getByLabelText("Pairing data"), { target: { value: JSON.stringify(pairingPayload()) } });
    fireEvent.click(screen.getByRole("button", { name: "Review connection" }));

    expect(screen.getByRole("button", { name: "Verify and connect" })).toBeTruthy();
    expect(mocks.pairWithDesktop).not.toHaveBeenCalled();
  });

  it("requires explicit trust before using scanned private HTTP", async () => {
    mocks.scan.mockResolvedValueOnce({ content: JSON.stringify(pairingPayload("private-http")) });
    render(<PairingScreen onPaired={vi.fn()} onDemo={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Scan pairing code" }));

    const connect = await screen.findByRole("button", { name: "Verify and connect" }) as HTMLButtonElement;
    expect(connect.disabled).toBe(true);
    expect(screen.getByText("Trust this private HTTP connection")).toBeTruthy();
    expect(mocks.pairWithDesktop).not.toHaveBeenCalled();
  });
});

function renderApp(queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return render(<QueryClientProvider client={queryClient}><App /></QueryClientProvider>);
}

describe("local 3D files", () => {
  async function browse() {
    mocks.loadCredential.mockResolvedValueOnce(credential);
    renderApp();
    fireEvent.click(await screen.findByRole("button", { name: "Capture" }));
    fireEvent.click(await screen.findByRole("tab", { name: "3D file" }));
    fireEvent.click(screen.getByRole("button", { name: "Browse 3D files" }));
  }

  it("keeps the picker and its error visible when opening a file fails", async () => {
    let rejectOpen!: (reason: Error) => void;
    const pending = new Promise<never>((_, reject) => { rejectOpen = reject; });
    mocks.open.mockResolvedValueOnce("content://downloads/document/128");
    mocks.stageSelectedStl.mockReturnValueOnce(pending);
    await browse();
    await waitFor(() => expect(mocks.stageSelectedStl).toHaveBeenCalledOnce());
    rejectOpen(new Error("Unsupported file"));
    expect(await screen.findByText("Unsupported file")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Browse 3D files" })).toBeTruthy();
  });

  it("keeps Android providers unfiltered when replacing the model", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android");
    mocks.open.mockResolvedValueOnce("content://downloads/document/128");
    mocks.stageSelectedStl.mockResolvedValueOnce({
      cachePath: "cache/model.obj", filename: "model.obj", extension: "obj", byteSize: 64,
    });
    await browse();
    const buttons = await screen.findAllByRole("button", { name: "Replace 3D file" });
    fireEvent.click(buttons[0]);
    expect(mocks.open).toHaveBeenNthCalledWith(2, expect.objectContaining({ filters: undefined }));
  });
});

describe("saved companion credentials", () => {
  it("suspends identity retries while hidden and resumes without an online event", async () => {
    mocks.loadCredential.mockResolvedValueOnce(credential);
    mocks.verifyServerIdentity.mockRejectedValue(new Error("Server unavailable"));
    mocks.listOfflineManifests.mockResolvedValue([manifest]);
    mocks.listOfflineLibrary.mockResolvedValue([offlineSnapshot]);
    focusManager.setFocused(false);
    vi.useFakeTimers();
    await act(async () => { renderApp(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(mocks.verifyServerIdentity).toHaveBeenCalledOnce();
    await act(async () => { focusManager.setFocused(true); });
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(mocks.verifyServerIdentity).toHaveBeenCalledTimes(2);
    await act(async () => { focusManager.setFocused(false); });
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(mocks.verifyServerIdentity).toHaveBeenCalledTimes(2);
  });

  it("opens cached projects after an identity network failure", async () => {
    mocks.loadCredential.mockResolvedValueOnce(credential);
    mocks.verifyServerIdentity.mockRejectedValueOnce(new Error("Could not reach the Volum server through the selected network."));
    mocks.listOfflineManifests.mockResolvedValueOnce([manifest]);
    mocks.listOfflineLibrary.mockResolvedValueOnce([offlineSnapshot]);

    renderApp();

    expect(await screen.findByText("Cached project")).toBeTruthy();
    expect(screen.getByText("The server is unreachable. Showing offline copies.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Filter and sort" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Format" }), { target: { value: "step" } });
    fireEvent.click(screen.getByRole("button", { name: "Show projects" }));
    expect(await screen.findByText("No projects found")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove filter STEP" }));
    expect(await screen.findByText("Cached project")).toBeTruthy();
    expect(mocks.requestJson).not.toHaveBeenCalled();
  });

  it("only requests shared Nurb cards when advertised and drops them when sharing stops", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mocks.loadCredential.mockResolvedValueOnce(credential);
    mocks.listOfflineManifests.mockResolvedValue([]);
    let enabled: boolean | undefined;
    mocks.requestJson.mockImplementation(async (_credential: Credential, path: string) => {
      if (path === "/api/v1/status") return { libraryRevision: "1", capabilities: { nurbProjects: enabled } };
      if (path.startsWith("/api/v1/projects?")) return { total: 1, items: [offlineSnapshot.detail] };
      if (path === "/api/v1/nurb/projects") return {
        projects: [], folders: [{ id: "nurb1", name: "Hinge", parts: ["pin"], models: [] }], databaseUnavailable: false,
      };
      return [];
    });
    renderApp(client);
    expect(await screen.findByText("1 project")).toBeTruthy();
    expect(mocks.requestJson).not.toHaveBeenCalledWith(credential, "/api/v1/nurb/projects");
    enabled = true;
    await client.invalidateQueries({ queryKey: ["status"] });
    fireEvent.click(await screen.findByText("Hinge"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    enabled = false;
    await client.invalidateQueries({ queryKey: ["status"] });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByText("Hinge")).toBeNull();
    expect(screen.getByText("1 project")).toBeTruthy();
  });

  it("switches to saved projects on a live disconnect and restores the server list after retry", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mocks.loadCredential.mockResolvedValueOnce(credential);
    mocks.listOfflineManifests.mockResolvedValue([manifest]);
    mocks.listOfflineLibrary.mockResolvedValue([offlineSnapshot]);
    let reachable = true;
    mocks.requestJson.mockImplementation(async (_credential: Credential, path: string) => {
      if (!reachable) throw new CompanionError("Offline", 0, "connection_failed");
      if (path === "/api/v1/status") return { libraryRevision: "1", capabilities: { organizationWrites: true } };
      if (path.startsWith("/api/v1/projects?")) return { total: 1, items: [{ ...offlineSnapshot.detail, displayName: "Server project" }] };
      return [];
    });
    renderApp(client);
    expect(await screen.findByText("Server project")).toBeTruthy();
    expect(mocks.listOfflineLibrary).not.toHaveBeenCalled();
    reachable = false;
    await client.invalidateQueries({ queryKey: ["status"] });
    expect(await screen.findByText("Cached project")).toBeTruthy();
    expect(screen.queryByText("Server project")).toBeNull();
    reachable = true;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Server project")).toBeTruthy();
    expect(screen.queryByText("Cached project")).toBeNull();
  });

  it("keeps the identity error screen after a server identity mismatch", async () => {
    mocks.loadCredential.mockResolvedValueOnce(credential);
    mocks.verifyServerIdentity.mockRejectedValueOnce(new CompanionError("That address belongs to a different Volum server.", 0, "server_identity_mismatch"));
    mocks.listOfflineManifests.mockResolvedValueOnce([manifest]);

    renderApp();

    expect(await screen.findByText("Server identity could not be verified")).toBeTruthy();
    expect(screen.queryByText("Cached project")).toBeNull();
    expect(mocks.listOfflineManifests).not.toHaveBeenCalled();
  });

  it("keeps the identity error screen when no offline projects exist", async () => {
    mocks.loadCredential.mockResolvedValueOnce(credential);
    mocks.verifyServerIdentity.mockRejectedValueOnce(new Error("Could not reach the Volum server through the selected network."));

    renderApp();

    expect(await screen.findByText("Server identity could not be verified")).toBeTruthy();
    expect(screen.queryByText("The server is unreachable. Showing offline copies.")).toBeNull();
  });

  it("clears a revoked device and returns to pairing", async () => {
    mocks.loadCredential.mockResolvedValueOnce(credential);
    mocks.verifyServerIdentity.mockResolvedValueOnce(credential.baseUrl);
    mocks.requestJson.mockImplementation(async (_credential: Credential, path: string) => {
      if (path === "/api/v1/status") throw new CompanionError("This device is no longer paired.", 401, "unauthorized");
      throw new Error("Unexpected Companion request");
    });

    renderApp();

    expect(await screen.findByText("This device is no longer paired with the server")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pair again" }));

    expect(await screen.findByRole("button", { name: "Scan pairing code" })).toBeTruthy();
    expect(mocks.clearOfflineProjects).toHaveBeenCalledWith(credential.serverId);
    expect(mocks.clearMediaCache).toHaveBeenCalledWith(credential.serverId);
    expect(mocks.clearCredential).toHaveBeenCalledOnce();
  });
});
