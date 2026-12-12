/** @vitest-environment jsdom */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BackendConnectionStatus } from "../../types";
import { setAppLanguage } from "../../lib/i18n";
import { configureRemoteMirror, connectRemote, inspectLibraryMigration, startLibraryMigration, syncRemoteMirror } from "../../lib/tauri/api";
import { RemoteConnection } from "./RemoteConnection";

const mocks = vi.hoisted(() => ({
  pendingLibraryMigration: vi.fn(),
  onBackendEvent: vi.fn(),
}));

vi.mock("../../lib/tauri/api", () => ({
  api: {},
  isTauri: () => false,
  pendingLibraryMigration: mocks.pendingLibraryMigration,
  onBackendEvent: mocks.onBackendEvent,
  configureRemoteMirror: vi.fn(),
  connectRemote: vi.fn(),
  forgetRemoteServer: vi.fn(),
  initializeBackend: vi.fn(),
  remoteServerStatus: vi.fn(),
  listMirroredAssets: vi.fn(),
  rollbackLibraryMigration: vi.fn(),
  syncRemoteMirror: vi.fn(),
  useLocalBackend: vi.fn(),
  useRemoteBackend: vi.fn(),
  abandonLibraryMigration: vi.fn(),
  inspectLibraryMigration: vi.fn(),
  resumeLibraryMigration: vi.fn(),
  startLibraryMigration: vi.fn(),
}));

vi.mock("../mirror/useRemoteMirror", () => ({
  useRemoteMirror: () => ({
    busy: false,
    settings: undefined,
    projects: [],
    refresh: vi.fn(),
    changeMode: vi.fn(),
  }),
}));

const localStatus: BackendConnectionStatus = {
  mode: "local",
  configured: false,
  online: true,
  mirrorEnabled: false,
};

describe("remote connection settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAppLanguage("en");
    mocks.pendingLibraryMigration.mockResolvedValue(undefined);
    mocks.onBackendEvent.mockResolvedValue(() => {});
  });

  afterEach(cleanup);

  it("starts online only and downloads all originals when the folder is chosen", async () => {
    const status: BackendConnectionStatus = { ...localStatus, mode: "remote", serverId: "nas", configured: true };
    const next = { ...status, mirrorEnabled: true, mirrorMode: "all" as const, mirrorPath: "/Users/you/Volum Mirror" };
    vi.mocked(configureRemoteMirror).mockResolvedValue(next);
    vi.mocked(syncRemoteMirror).mockResolvedValue({ downloaded: 2, uploaded: 0, unchanged: 0, conflicts: 0, removed: 0, totalAssets: 2, cursor: 9, completedAt: new Date().toISOString() });
    const onChange = vi.fn();
    const client = new QueryClient();
    const view = (status: BackendConnectionStatus) => <QueryClientProvider client={client}><RemoteConnection status={status} onChange={onChange} /></QueryClientProvider>;
    const { rerender } = render(view(status));
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("radio", { name: /Online only/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: /Entire library/ }));
    expect(syncRemoteMirror).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Choose local folder" }));
    await waitFor(() => expect(syncRemoteMirror).toHaveBeenCalledOnce());
    expect(configureRemoteMirror).toHaveBeenCalledWith(next.mirrorPath, true, "all");
    expect(onChange).toHaveBeenCalledWith(next);
    rerender(view(next));
    fireEvent.click(screen.getByRole("radio", { name: /Online only/ }));
    fireEvent.click(screen.getByRole("button", { name: "Stop syncing files" }));
    expect(configureRemoteMirror).toHaveBeenLastCalledWith(undefined, false);
    expect(screen.getByText(/separate library/)).toBeTruthy();
  });

  it("shows reconnection and hides switching libraries after migration", async () => {
    const status = { ...localStatus, mode: "remote" as const, configured: true, online: false, localLibraryRetired: true };
    render(<QueryClientProvider client={new QueryClient()}><RemoteConnection status={status} onChange={vi.fn()} /></QueryClientProvider>);
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Use local library" })).toBeNull();
    expect(await screen.findByText("Pair this server again")).toBeTruthy();
  });

  it("keeps raw server pairing data behind an explicit dialog", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><RemoteConnection status={localStatus} onChange={vi.fn()} /></QueryClientProvider>);

    expect(screen.queryByRole("textbox", { name: "Server pairing data" })).toBeNull();
    const connectButton = await screen.findByRole("button", { name: /Connect to a Volum server…/ });
    expect(screen.getAllByText("Experimental")).toHaveLength(2);
    fireEvent.click(connectButton);

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Server pairing data" })).toBeTruthy();
  });

  it("reports failed pairing in the dialog and clears the code on cancel", async () => {
    vi.mocked(connectRemote).mockRejectedValueOnce(new Error("Expired code"));
    render(<QueryClientProvider client={new QueryClient()}><RemoteConnection status={localStatus} onChange={vi.fn()} /></QueryClientProvider>);
    const connect = await screen.findByRole("button", { name: /Connect to a Volum server/ });
    fireEvent.click(connect);
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "  expired  " } });
    fireEvent.click(dialog.getByRole("button", { name: "Pair and connect" }));
    expect((await dialog.findByRole("alert")).textContent).toBe("Expired code");
    expect(connectRemote).toHaveBeenCalledWith("expired");
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    fireEvent.click(connect);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("only starts a NAS transfer after reviewing the library and accepting missing originals", async () => {
    vi.mocked(inspectLibraryMigration).mockResolvedValue({
      stats: { projects: 1, files: 1, photos: 0, missingFiles: 1, totalBytes: 120, collections: 0, tags: 0, linkedProjects: 1, managedProjects: 0 },
      missing: [{ projectName: "Lamp", filename: "lamp.stl", source: "disk" }], unreadablePhotos: [], canMigrate: true
    });
    const onChange = vi.fn();
    const status = { ...localStatus, mode: "remote" as const, localLibraryRetired: true };
    vi.mocked(startLibraryMigration).mockResolvedValue(status);
    render(<QueryClientProvider client={new QueryClient()}><RemoteConnection status={localStatus} onChange={onChange} /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Review…" }));
    const dialog = within(screen.getByRole("dialog"));
    const move = await dialog.findByRole("button", { name: "Copy and make NAS primary" });
    fireEvent.change(dialog.getByRole("textbox", { name: "NAS transfer data" }), { target: { value: "code" } });
    expect(move.hasAttribute("disabled")).toBe(true);
    expect(startLibraryMigration).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("checkbox"));
    fireEvent.click(move);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(status));
    expect(startLibraryMigration).toHaveBeenCalledWith("code", true);
    expect(connectRemote).not.toHaveBeenCalled();
  });

  it("keeps an interrupted migration separate from connecting to a different server", async () => {
    mocks.pendingLibraryMigration.mockResolvedValue({ id: "interrupted" });
    render(<QueryClientProvider client={new QueryClient()}><RemoteConnection status={{ ...localStatus, configured: true }} onChange={vi.fn()} /></QueryClientProvider>);
    expect(await screen.findByText("Resume interrupted NAS migration")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Connect to another server/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Forget server/ })).toBeNull();
  });
});
