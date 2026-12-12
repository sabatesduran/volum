/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initializeBackend, remoteServerStatus, syncRemoteMirror } from "../../lib/tauri/api";
import { useServerSync } from "./useServerSync";

vi.mock("../../lib/tauri/api", () => ({
  initializeBackend: vi.fn(), remoteServerStatus: vi.fn(), syncRemoteMirror: vi.fn(async () => ({})),
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });

function setup(mirrorEnabled: boolean, online: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const backend = { mode: "remote" as const, serverId: "nas", configured: true, mirrorEnabled, online };
  vi.mocked(initializeBackend).mockResolvedValue(backend);
  vi.mocked(remoteServerStatus).mockResolvedValue({ serverId: "nas", libraryRevision: "1", projectCount: 2 });
  const hook = renderHook(useServerSync, {
    wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  return { client, backend, ...hook };
}

describe("desktop server sync", () => {
  it("automatically retries when launched offline and reconciles the copy after reconnecting", async () => {
    vi.useFakeTimers();
    const { backend, result } = setup(true, false);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(result.current.backend?.online).toBe(false);
    expect(remoteServerStatus).not.toHaveBeenCalled();
    vi.mocked(initializeBackend).mockResolvedValue({ ...backend, online: true });
    await act(async () => { await vi.advanceTimersByTimeAsync(10_050); });
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(result.current.backend?.online).toBe(true);
    expect(syncRemoteMirror).toHaveBeenCalledOnce();
  });

  it.each([true, false])("invalidates old project details on a new revision, mirror enabled = %s", async (enabled) => {
    const { client } = setup(enabled, true);
    await waitFor(() => expect(remoteServerStatus).toHaveBeenCalledOnce());
    client.setQueryData(["model", "closed"], { title: "old" });
    vi.mocked(remoteServerStatus).mockResolvedValue({ serverId: "nas", libraryRevision: "2", projectCount: 3 });
    await act(async () => { await client.invalidateQueries({ queryKey: ["remote-status"] }); });
    await waitFor(() => expect(client.getQueryState(["model", "closed"])?.isInvalidated).toBe(true));
    expect(syncRemoteMirror).toHaveBeenCalledTimes(enabled ? 1 : 0);
  });
});
