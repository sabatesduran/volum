import { useMutation, useQueryClient } from "@tanstack/react-query";
import { open } from "@tauri-apps/plugin-dialog";
import { ArrowRight, FolderOpen, FolderPlus, HardDrive, RefreshCw, Trash2 } from "lucide-react";
import { api, isTauri } from "../../lib/tauri/api";
import { formatDate } from "../../lib/format";
import { plural, t } from "../../lib/i18n";
import type { LibraryRoot } from "../../types";
import { SettingsError, SettingsRow } from "./SettingsRow";

const statusNames = { online: "Online", offline: "Offline", scanning: "Scanning", paused: "Paused", error: "Error" };

async function chooseFolder(title: string, previewPath: string) {
  const path = isTauri() ? await open({ directory: true, multiple: false, title }) : previewPath;
  return typeof path === "string" ? path : undefined;
}

interface LibrarySettingsProps {
  roots: LibraryRoot[];
  onNavigate: React.MouseEventHandler<HTMLAnchorElement>;
}

export function LibrarySettings({ roots, onNavigate }: LibrarySettingsProps) {
  const client = useQueryClient();
  const managed = roots.find(root => root.rootKind === "managed");
  const linked = roots.filter(root => root.rootKind === "linked");
  const refresh = (...keys: string[]) => Promise.all(keys.map(key => client.invalidateQueries({ queryKey: [key] })));
  const library = useMutation({
    networkMode: "always",
    mutationFn: async (action: "choose" | "inbox" | "reconnect") => {
      if (action === "inbox") {
        const result = await api.importInbox();
        await refresh("models", "roots", "library-assets", "folders");
        return result.errors.length
          ? t("Imported {count} projects. Check {errors} items in Inbox.", { count: result.projectIds.length, errors: result.errors.length })
          : plural(result.projectIds.length, "Imported 1 project from Inbox.", "Imported {count} projects from Inbox.");
      }
      const path = await chooseFolder(t("Choose the managed Volum library"), "/Users/you/Volum");
      if (!path) return;
      if (managed && action === "reconnect") {
        await api.reconnectRoot(managed.id, path);
      } else {
        await api.configureManagedLibrary(path);
      }
      await refresh("roots", "managed-library", "preferences");
      if (managed && action === "reconnect") await api.startScan(managed.id);
    }
  });
  const folders = useMutation({
    networkMode: "always",
    mutationFn: async (action: { type: "add" } | { type: "remove" | "reconnect" | "scan"; root: LibraryRoot }) => {
      if (action.type === "remove") {
        if (!window.confirm(t("Remove “{name}” from Volum? Its project data will be removed. Files stay on disk.", { name: action.root.displayName }))) return;
        await api.removeRoot(action.root.id);
        await refresh("roots", "preferences", "models", "folders", "library-assets", "collections", "duplicate-stats", "duplicate-groups");
        return;
      }
      let id: string;
      if (action.type === "add") {
        const path = await chooseFolder(t("Choose a 3D project folder"), "/Users/you/New Projects");
        if (!path) return;
        id = (await api.addRoot(path)).id;
      } else {
        id = action.root.id;
        if (action.type === "reconnect") {
          const path = await chooseFolder(t("Reconnect model library"), action.root.path);
          if (!path) return;
          await api.reconnectRoot(id, path);
        }
      }
      if (action.type !== "scan") await refresh("roots", "preferences");
      await api.startScan(id);
      return t("Scan started. You can keep using Volum.");
    }
  });
  return (
    <section className="settings-section" id="library">
      <div className="settings-section__header">
        <div><h2>{t("Library")}</h2><p>{t("Choose where Volum stores projects and which folders it scans.")}</p></div>
      </div>
      <SettingsRow icon={HardDrive} title={t("Managed Volum library")} description={<>
        {managed && <span className="settings-path">{managed.path}</span>}
        {t(!managed ? "Choose a folder before creating empty, copied, or moved projects." : managed.status === "offline"
          ? "Reconnect the managed folder to access these projects."
          : "Volum organizes projects here and includes them in backups.")}
      </>}>
        <button className="button button--quiet" disabled={library.isPending}
          onClick={() => library.mutate(!managed ? "choose" : managed.status === "offline" ? "reconnect" : "inbox")}>
          {t(!managed ? "Choose…" : managed.status === "offline" ? "Reconnect" : library.isPending ? "Importing Inbox…" : "Import Inbox")}
        </button>
      </SettingsRow>
      <SettingsError error={library.error} />
      {library.data && <p className="settings-feedback" role="status">{library.data}</p>}
      <div className="settings-group">
        <div className="settings-group__heading">
          <div><h3>{t("Linked folders")}</h3><p>{t("Volum watches these folders. Your files stay exactly where they are.")}</p></div>
          <button className="button button--quiet" disabled={folders.isPending} onClick={() => folders.mutate({ type: "add" })}>
            <FolderPlus size={15} />{t("Add folder")}
          </button>
        </div>
        {linked.map(root => (
          <SettingsRow key={root.id} icon={FolderOpen} title={root.displayName} description={<>
            <span className="settings-path">{root.path}</span>
            {plural(root.modelCount, "{count} project", "{count} projects")}
            {root.lastScanAt && <> · {t("Scanned {date}", { date: formatDate(root.lastScanAt) })}</>}
          </>}>
            <div className="settings-actions">
              <span className={`status-pill status-pill--${root.status}`}>{t(statusNames[root.status])}</span>
              {root.status === "offline" ? (
                <button className="button button--quiet" disabled={folders.isPending} onClick={() => folders.mutate({ type: "reconnect", root })}>{t("Reconnect")}</button>
              ) : (
                <button className="icon-button" disabled={folders.isPending || root.status === "scanning"} onClick={() => folders.mutate({ type: "scan", root })}
                  aria-label={t("Rescan")} title={t("Rescan")}><RefreshCw size={16} /></button>
              )}
              <button className="icon-button" disabled={folders.isPending || root.status === "scanning"} onClick={() => folders.mutate({ type: "remove", root })}
                aria-label={t("Remove {name}", { name: root.displayName })} title={t("Remove library")}><Trash2 size={16} /></button>
            </div>
          </SettingsRow>
        ))}
        <SettingsError error={folders.error} />
        {folders.data && <p className="settings-feedback" role="status">{folders.data}</p>}
      </div>
      <a className="settings-link" href="#advanced" onClick={onNavigate}>
        {t("Connect to a server or move this library to a NAS…")}<ArrowRight size={14} />
      </a>
    </section>
  );
}
