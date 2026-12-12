import { useMutation, useQueryClient } from "@tanstack/react-query";
import { save } from "@tauri-apps/plugin-dialog";
import { FileJson, HardDrive, Images, ListRestart, Server, Stethoscope } from "lucide-react";
import { t } from "../../lib/i18n";
import { clearCachedObjectUrls } from "../../lib/mediaCache";
import { clearCachedViewerPayloads } from "../../lib/viewerMeshCache";
import { api, isTauri } from "../../lib/tauri/api";
import type { LibraryRoot } from "../../types";
import { SettingsError, SettingsRow } from "./SettingsRow";

async function exportJson(kind: "metadata" | "diagnostics") {
  if (!isTauri()) return t("Open Volum Desktop to export files.");
  const path = await save({
    title: t(kind === "diagnostics" ? "Export redacted diagnostics" : "Export Volum metadata"),
    defaultPath: `volum-${kind}.json`,
    filters: [{ name: "JSON", extensions: ["json"] }]
  });
  if (!path) return;
  if (kind === "diagnostics") await api.exportDiagnostics(path, true);
  else await api.exportMetadata(path);
  return t("Saved to {path}", { path });
}

export function Troubleshooting({ roots }: { roots: LibraryRoot[] }) {
  const client = useQueryClient();
  const scannable = roots.filter(root => root.status !== "scanning" && root.status !== "offline");
  const action = useMutation({
    networkMode: "always",
    mutationFn: async (tool: "index" | "cache" | "diagnostics") => {
      if (tool === "diagnostics") return exportJson(tool);
      if (tool === "cache") {
        if (!window.confirm(t("Clear all generated previews? They will be rebuilt as needed."))) return;
        await api.clearPreviewCache();
        clearCachedObjectUrls();
        clearCachedViewerPayloads();
        return t("Preview cache cleared. Previews will be rebuilt as needed.");
      }
      const results = await Promise.allSettled(scannable.map(root => api.startScan(root.id)));
      await client.invalidateQueries({ queryKey: ["roots"] });
      const errors = results.flatMap((result, index) => result.status === "rejected"
        ? [`${scannable[index].displayName} — ${String(result.reason)}`] : []);
      if (errors.length) throw new Error(errors.join("\n"));
      return t("Scan started. You can keep using Volum.");
    },
  });
  return (
    <div className="settings-group">
      <h3>{t("Troubleshooting")}</h3>
      <SettingsRow icon={ListRestart} title={t("Library index")} description={t("Scan connected folders for new or missing files.")}>
        <button className="button button--quiet" disabled={action.isPending || !scannable.length} onClick={() => action.mutate("index")}>
          {t(roots.some(root => root.status === "scanning") && !scannable.length ? "Scanning" : "Scan now")}
        </button>
      </SettingsRow>
      <SettingsRow icon={Images} title={t("Preview cache")} description={t("Remove generated previews. Volum recreates them when needed.")}>
        <button className="button button--quiet" disabled={action.isPending} onClick={() => action.mutate("cache")}>
          {t(action.isPending && action.variables === "cache" ? "Clearing…" : "Clear cache")}
        </button>
      </SettingsRow>
      <SettingsRow icon={Stethoscope} title={t("Diagnostics")} description={t("Save a JSON report with folder paths hidden. Nothing is sent.")}>
        <button className="button button--quiet" aria-label={t("Export diagnostics")} disabled={action.isPending} onClick={() => action.mutate("diagnostics")}>{t("Export…")}</button>
      </SettingsRow>
      {action.data && <p className="settings-feedback" role="status">{action.data}</p>}
      <SettingsError error={action.error} />
    </div>
  );
}

export function PrivacySettings({ remote }: { remote: boolean }) {
  const metadata = useMutation({ mutationFn: () => exportJson("metadata"), networkMode: "always" });
  return (
    <section className="settings-section" id="privacy">
      <div className="settings-section__header">
        <div><h2>{t("Privacy & data")}</h2><p>{t("Volum does not require an account or collect analytics.")}</p></div>
      </div>
      <SettingsRow
        icon={remote ? Server : HardDrive}
        title={t(remote ? "Remote library" : "Local library")}
        description={t(remote
          ? "Changes are saved on your server. You can choose which originals to keep on this computer in Remote library."
          : "Your index and previews stay on this computer. Paired devices can access your library when mobile access is on.")}
      />
      <SettingsRow icon={Server} title={t("Network access")} description={t("Volum checks for updates automatically. Opening About loads projects from didac.dev.")} />
      {!remote && <>
        <SettingsRow icon={FileJson} title={t("Export metadata")} description={t("Save collections, materials, notes and favorites as JSON.")}>
          <button className="button button--quiet" aria-label={t("Export metadata")} disabled={metadata.isPending} onClick={() => metadata.mutate()}>{t("Export…")}</button>
        </SettingsRow>
        {metadata.data && <p className="settings-feedback" role="status">{metadata.data}</p>}
        <SettingsError error={metadata.error} />
      </>}
    </section>
  );
}
