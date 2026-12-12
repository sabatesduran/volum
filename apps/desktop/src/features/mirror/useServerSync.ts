import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { initializeBackend, remoteServerStatus, syncRemoteMirror } from "../../lib/tauri/api";

const pollInterval = 10_000;
const libraryKeys = [
  "roots", "models", "model", "folders", "collections", "tags", "materials", "saved-searches",
  "custom-fields", "duplicate-groups", "duplicate-stats", "project-documentation",
  "related-models", "library-assets",
];

export function useServerSync() {
  const client = useQueryClient();
  const { data: backend, isLoading: backendLoading, error: backendError, refetch: retryBackend } = useQuery({
    queryKey: ["backend-connection"],
    queryFn: initializeBackend,
    retry: false,
    refetchInterval: ({ state }) => state.data?.mode === "remote" && !state.data.online ? pollInterval : false,
  });
  const remote = backend?.mode === "remote";
  const { data: status, isError: remoteOffline } = useQuery({
    queryKey: ["remote-status", backend?.serverId],
    queryFn: remoteServerStatus,
    enabled: remote && backend.online,
    refetchInterval: pollInterval,
    retry: 1,
  });

  // Rust also checks for edits made outside Volum every five minutes.
  // Refresh sooner after reconnects and changes from another device.
  const observed = useRef<{ serverId?: string; revision?: string } | undefined>(undefined);
  useEffect(() => {
    if (!remote) {
      observed.current = backend?.configured ? { serverId: backend.serverId } : undefined;
      return;
    }
    const serverId = backend.serverId;
    if (!backend.online || remoteOffline) {
      observed.current = { serverId };
      return;
    }
    if (!status || status.serverId !== serverId) return;
    const previous = observed.current;
    observed.current = { serverId, revision: status.libraryRevision };
    if (!previous || previous.serverId !== serverId || previous.revision === status.libraryRevision) return;
    for (const key of libraryKeys) void client.invalidateQueries({ queryKey: [key] });
    if (backend.mirrorEnabled) {
      // The controller records errors in the mirror settings for the next retry.
      void syncRemoteMirror().catch(() => undefined).finally(() => {
        for (const key of ["remote-mirror-settings", "mirrored-projects", "mirrored-assets"]) {
          void client.invalidateQueries({ queryKey: [key, serverId] });
        }
      });
    }
  }, [backend, client, remote, remoteOffline, status]);
  return { backend, backendLoading, backendError, retryBackend, remoteOffline };
}
