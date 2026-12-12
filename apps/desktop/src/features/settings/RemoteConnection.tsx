import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Cable, Check, DatabaseBackup, ExternalLink, FolderOpen, HardDrive, ListChecks, LoaderCircle, RefreshCw, Server, Trash2 } from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { api, configureRemoteMirror, connectRemote, forgetRemoteServer, initializeBackend, isTauri, listMirroredAssets, pendingLibraryMigration, remoteServerStatus, rollbackLibraryMigration, syncRemoteMirror, useLocalBackend, useRemoteBackend } from "../../lib/tauri/api";
import type { BackendConnectionStatus } from "../../types";
import { formatBytes } from "../../lib/format";
import { useRemoteMirror } from "../mirror/useRemoteMirror";
import { Dialog } from "../../components/Dialog";
import { SettingsError, SettingsRow } from "./SettingsRow";
import { intlLocale, t } from "../../lib/i18n";
import { LibraryMigration } from "./LibraryMigration";

const storageModes = [
  { mode: "online", Icon: Server, title: "Online only", description: "Browse the server without keeping originals here." },
  { mode: "selected", Icon: ListChecks, title: "Selected projects", description: "Choose projects, folders, or collections." },
  { mode: "all", Icon: HardDrive, title: "Entire library", description: "Keep every original file on this Desktop." },
] as const;
type StorageMode = typeof storageModes[number]["mode"];

function syncDate(value: string) {
  return new Date(value).toLocaleString(intlLocale, { dateStyle: "short", timeStyle: "short" });
}

interface Props {
  status: BackendConnectionStatus;
  onChange: (status: BackendConnectionStatus) => void;
  compact?: boolean;
}

export function RemoteConnection({ status, onChange, compact = false }: Props) {
  const [payload, setPayload] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [syncMessage, setSyncMessage] = useState("");
  const [setupMode, setSetupMode] = useState<StorageMode>();
  const [pairingOpen, setPairingOpen] = useState(false);
  const mirror = useRemoteMirror();
  const { data: server } = useQuery({ queryKey: ["remote-status", status.serverId], queryFn: remoteServerStatus, enabled: false });
  const readOnly = server?.capabilities?.organizationWrites === false;
  const pendingMigration = useQuery({ queryKey: ["pending-library-migration"], queryFn: async () => (await pendingLibraryMigration()) ?? null, retry: false });
  const act = async (name: string, action: () => Promise<BackendConnectionStatus>) => {
    setBusy(name); setError(""); setSyncMessage("");
    try { onChange(await action()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(""); }
  };
  const mirrorAction = async (name: string, action: () => Promise<void>) => {
    setBusy(name); setError(""); setSyncMessage("");
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { await mirror.refresh(); setBusy(""); }
  };
  const rollback = async () => {
    setBusy("rollback"); setError("");
    try {
      onChange(await rollbackLibraryMigration(true));
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy("");
    }
  };
  const sync = async () => {
    const report = await syncRemoteMirror();
    setSyncMessage(t("Synced {total} files · {downloaded} downloaded · {uploaded} uploaded{conflicts}", {
      total: report.totalAssets,
      downloaded: report.downloaded,
      uploaded: report.uploaded,
      conflicts: report.conflicts ? t(" · {count} conflicts preserved", { count: report.conflicts }) : "",
    }));
  };
  const closePairing = () => {
    if (busy) return;
    setPairingOpen(false);
    setPayload("");
    setError("");
  };
  const pair = async () => {
    setBusy("pair"); setError("");
    try {
      onChange(await connectRemote(payload.trim()));
      setPayload("");
      setSetupMode(undefined);
      setSyncMessage("");
      setPairingOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally { setBusy(""); }
  };
  const pairingTitle = t(status.localLibraryRetired ? "Pair this server again" : status.configured ? "Connect to another server" : "Connect to a Volum server");
  const mirrorSettings = mirror.settings;
  const activeMode = status.mirrorEnabled ? mirrorSettings?.mode ?? status.mirrorMode ?? "all" : "online";
  const choice = setupMode ?? activeMode;
  const working = Boolean(busy) || mirror.busy;
  const lastSync = mirrorSettings ? mirrorSettings.lastSyncAt : status.lastSyncAt;
  const syncError = status.mirrorEnabled && (mirror.error ? String(mirror.error) : mirrorSettings ? mirrorSettings.lastError : status.lastError);
  const available = mirror.projects.filter((project) => project.assetCount > 0 && project.assetCount === project.availableAssetCount);
  const localBytes = mirror.projects.reduce((total, project) => total + project.byteSize, 0);
  const applyMode = async (path?: string) => {
    if (choice === "online") {
      onChange(await configureRemoteMirror(undefined, false));
    } else if (status.mirrorEnabled) {
      await mirror.changeMode(choice);
    } else {
      onChange(await configureRemoteMirror(path, true, choice));
      await sync();
    }
    setSetupMode(undefined);
  };
  const chooseMirrorFolder = async () => {
    const path = isTauri() ? await open({ directory: true, multiple: false, title: t("Choose a folder for local project files") }) : "/Users/you/Volum Mirror";
    if (!path || Array.isArray(path)) return;
    await applyMode(path);
  };
  const selectedRuleCount = (mirrorSettings?.folderIds.length ?? 0) + (mirrorSettings?.collectionIds.length ?? 0);
  return (
    <div className={`remote-connection ${compact ? "remote-connection--compact" : ""}`}>
      {status.mode === "local" ? (
        <div className="settings-group__heading">
          <h3>{t("Library hosting")}</h3>
          <span className="settings-location"><HardDrive size={14} />{t("This computer")}</span>
        </div>
      ) : (
        <div className="remote-connection__summary">
          <span className={`root-icon root-icon--${status.online ? "online" : "offline"}`}><Server size={20} /></span>
          <div><strong>{status.serverName ?? t("Your Volum server")}</strong><small>{status.baseUrl}</small></div>
          <span className={`status-pill status-pill--${status.online ? "online" : "offline"}`}>{t(status.online ? "Connected" : "Offline")}</span>
        </div>
      )}
      {status.mode === "remote" && !status.online && <div className="remote-connection__offline">
        <p>{status.lastError ?? t("The server stopped responding.")}</p>
        <button className="button button--quiet" disabled={working} onClick={() => void act("retry", initializeBackend)}>{busy === "retry" ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}{t("Retry")}</button>
      </div>}
      {status.mode === "local" && status.configured && pendingMigration.isSuccess && !pendingMigration.data && <div className="settings-actions">
        <button className="button button--quiet" disabled={working} onClick={() => void act("remote", useRemoteBackend)}><Server size={15} />{t("Use {server}", { server: status.serverName ?? t("Your Volum server") })}</button>
        <button className="button button--quiet" disabled={working} onClick={() => { if (window.confirm(t("Forget this server? You will need to pair it again."))) void act("forget", forgetRemoteServer); }}><Trash2 size={15} />{t("Forget server")}</button>
      </div>}
      {status.mode === "remote" && status.online && <div className="remote-connection__mirror">
        <div>
          <strong>{t("Local project files")}</strong>
          <small>{t(readOnly ? "This server has disabled library changes. Local edits cannot upload until writing is enabled." : "Changes in Volum go directly to the server. Pair your phone with the same server to see them.")}</small>
        </div>
        <div className="mirror-mode-choices" role="radiogroup" aria-label={t("Local storage mode")}>
          {storageModes.map(({ mode, Icon, title, description }) =>
            <button key={mode} className={choice === mode ? "is-active" : ""} role="radio" aria-checked={choice === mode}
              disabled={working} onClick={() => { setSetupMode(mode); setSyncMessage(""); setError(""); }}>
              <Icon size={18} />
              <span><strong>{t(title)}</strong><small>{t(description)}</small></span>
              {choice === mode && <Check size={15} />}
            </button>
          )}
        </div>
        {choice === "online" && status.mirrorPath && <p className="remote-note">{t("Stopping sync leaves existing files on disk. Further edits to those files stay on this computer.")}</p>}
        {choice !== "online" && <>
          {!status.mirrorEnabled && !status.mirrorPath && <p className="remote-note">{t("Choose a dedicated folder on this computer so files stay available away from the NAS.")}</p>}
          {choice === "selected" && <p className="remote-note">{t("Use “Keep on this Desktop” on a project or save a folder or collection from its view. New matches sync automatically.")}</p>}
          <p className="remote-note">{t(readOnly ? "Open downloaded originals offline. Notes, tags and search need the server." : "Open originals offline. Volum checks for edits every 5 minutes while open and uploads changes to managed files when connected. Notes, tags and search need the server.")}</p>
          {!readOnly && <p className="remote-note">{t("Add new files through Volum. Server deletions also remove unedited copies.")}</p>}
        </>}
        {status.mirrorPath && <small className="mirror-path">{status.mirrorPath}</small>}
        {status.mirrorEnabled && <>
          <div className="mirror-status" role="status">
            <strong>{lastSync ? t("Last sync · {date}", { date: syncDate(lastSync) }) : t("Waiting for the first sync")}</strong>
            <small>{t(available.length === 1 ? "1 project available offline · {size}" : "{available} projects available offline · {size}", { available: available.length, size: formatBytes(localBytes) })}</small>
            {activeMode === "selected" && mirrorSettings && <small>{t("{projects} selected · {rules} rules · {excluded} excluded", { projects: mirrorSettings.projectIds.length, rules: selectedRuleCount, excluded: mirrorSettings.excludedProjectIds.length })}</small>}
          </div>
          {mirrorSettings?.lastConflictAt && <p className="remote-note">{t("Conflicting edits were saved in Conflicts/ on {date}. Review those files before removing them.", { date: syncDate(mirrorSettings.lastConflictAt) })}</p>}
        </>}
        {choice !== activeMode ? <div className="settings-actions">
          {choice !== "online" && !status.mirrorEnabled && <button className="button button--quiet" disabled={working} onClick={() => void mirrorAction("folder", chooseMirrorFolder)}><FolderOpen size={15} />{t("Choose local folder")}</button>}
          {(status.mirrorEnabled || status.mirrorPath) && <button className="button button--primary" disabled={working} onClick={() => void mirrorAction("mode", applyMode)}>{t(choice === "online" ? "Stop syncing files" : status.mirrorEnabled ? "Apply and sync" : "Resume in this folder")}</button>}
          <button className="button button--quiet" disabled={working} onClick={() => setSetupMode(undefined)}>{t("Cancel")}</button>
        </div> : status.mirrorEnabled && <div className="settings-actions">
          <button className="button button--quiet" disabled={working} onClick={() => void mirrorAction("sync", sync)}><RefreshCw size={15} />{t("Sync now")}</button>
        </div>}
        {["mode", "sync", "folder"].includes(busy) && <small role="status"><LoaderCircle className="spin" size={15} /> {t("Syncing…")}</small>}
        {syncMessage && !syncError && <p role="status" className="remote-note">{syncMessage}</p>}
        {syncError && !error && <div className="form-error" role="alert">{syncError}</div>}
      </div>}
      {status.mode === "remote" && !status.localLibraryRetired && (
        <SettingsRow icon={HardDrive} title={t("Local library")}
          description={t("This opens a separate library on this computer. Its changes will not sync to the server.")}>
          <button className="button button--quiet" disabled={working} onClick={() => void act("local", useLocalBackend)}>
            {t("Use local library")}
          </button>
        </SettingsRow>
      )}
      {status.localLibraryRetired && <div className="migration-rollback"><DatabaseBackup size={18} /><div><strong>{t("Desktop rollback copy")}</strong><small>{t("The former local library is frozen. Restore it only after stopping volumd; NAS changes made after migration are not merged back.")}</small></div><button className="button button--quiet" disabled={working} onClick={() => { if (window.confirm(t("Stop volumd first. Restore the old Desktop library and abandon any later NAS changes?"))) void rollback(); }}>{busy === "rollback" ? <LoaderCircle className="spin" size={15} /> : null}{t("Restore local copy")}</button></div>}
      {pendingMigration.isError && <div>
        <SettingsError error={pendingMigration.error} />
        <button className="button button--quiet" onClick={() => void pendingMigration.refetch()}>{t("Retry")}</button>
      </div>}
      {pendingMigration.isSuccess && !pendingMigration.data && (
        <SettingsRow
          icon={Cable}
          title={pairingTitle}
          description={t(status.mode === "local"
            ? "Open an existing server library. Your local projects stay on this computer."
            : "Choose “Pair device” on the server or “Pair a device” on the host Desktop, then “Copy pairing data”.")}
          experimental
        >
          <button className="button button--quiet" disabled={working}
            aria-label={t(status.localLibraryRetired ? "Pair this server again" : status.configured ? "Connect to another server…" : "Connect to a Volum server…")}
            onClick={() => { setError(""); setPairingOpen(true); }}>{t("Connect…")}</button>
        </SettingsRow>
      )}
      {status.mode === "local" && !status.localLibraryRetired && pendingMigration.isSuccess &&
        <LibraryMigration attention={Boolean(pendingMigration.data)} disabled={working} onComplete={onChange} />}
      {!pairingOpen && <SettingsError error={error} />}
      {pairingOpen && (
        <Dialog
          title={pairingTitle}
          subtitle={t("Choose “Pair device” on the server or “Pair a device” on the host Desktop, then “Copy pairing data”.")}
          onClose={closePairing} size="medium"
        >
          <div className="remote-connection__pair">
            <label className="field">
              <span>{t("Server pairing data")}</span>
              <textarea autoFocus rows={compact ? 3 : 5} value={payload} disabled={Boolean(busy)}
                onChange={(event) => { setPayload(event.target.value); setError(""); }}
                placeholder={t("Paste the pairing data here")} />
            </label>
            <SettingsError error={error} />
            <div className="dialog__actions">
              <button className="button button--quiet" disabled={Boolean(busy)} onClick={closePairing}>{t("Cancel")}</button>
              <button className="button button--primary" disabled={!payload.trim() || Boolean(busy)} onClick={() => void pair()}>
                {busy === "pair" ? <LoaderCircle className="spin" size={15} /> : <Cable size={15} />}{t("Pair and connect")}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export function RemoteOfflineScreen({ status, onChange }: Omit<Props, "compact">) {
  const { data: mirrored = [], error: mirrorError } = useQuery({ queryKey: ["mirrored-assets", status.serverId], queryFn: listMirroredAssets, enabled: status.mirrorEnabled, retry: false });
  const groups = useMemo(() => {
    const values = new Map<string, { name: string; assets: typeof mirrored }>();
    for (const asset of mirrored) {
      const group = values.get(asset.projectId) ?? { name: asset.projectName, assets: [] };
      group.assets.push(asset); values.set(asset.projectId, group);
    }
    return [...values.entries()];
  }, [mirrored]);
  return <div className="remote-offline-layout"><div className="onboarding remote-offline-screen"><div className="onboarding__panel"><div className="onboarding__art"><Server size={72} /></div></div><div className="onboarding__copy"><div className="eyebrow">{t("Remote library")}</div><h1>{t("{name} is offline.", { name: status.serverName ?? t("Your Volum server") })}</h1><p>{t(status.mirrorEnabled ? "Volum will reconnect automatically. Open downloaded files below. Edits to managed files sync when the server returns." : "Volum will reconnect automatically. Choose local project files when connected to use them offline.")}</p><RemoteConnection status={status} onChange={onChange} compact />{mirrorError && <p role="alert">{String(mirrorError)}</p>}{status.mirrorEnabled && !mirrorError && !mirrored.length && <p>{t("No files downloaded yet.")}</p>}</div></div>{mirrored.length > 0 && <section className="offline-mirror"><header><div><div className="eyebrow">{t("Local project files")}</div><h2>{t("Available original files")}</h2></div><span>{t("{projects} projects · {files} files", { projects: groups.length, files: mirrored.length })}</span></header><div className="offline-mirror__projects">{groups.map(([projectId, group]) => <section key={projectId}><header><strong>{group.name}</strong><small>{t("{count} files · {size}", { count: group.assets.length, size: formatBytes(group.assets.reduce((total, asset) => total + asset.byteSize, 0)) })}</small></header><div className="offline-mirror__list">{group.assets.map((asset) => <article key={asset.id}><span className="file-icon">{asset.filename.split(".").pop()?.toUpperCase()}</span><div><strong>{asset.filename}</strong><small>{formatBytes(asset.byteSize)}</small></div><button className="button button--quiet" onClick={() => void api.openAsset(asset.id)}><ExternalLink size={14} />{t("Open")}</button><button className="icon-button" onClick={() => void api.revealAsset(asset.id)} aria-label={t("Reveal local file")}><FolderOpen size={15} /></button></article>)}</div></section>)}</div></section>}</div>;
}
