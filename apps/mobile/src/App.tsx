import { confirmAction } from "./lib/confirm";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { focusManager, useQuery, useQueryClient } from "@tanstack/react-query";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { cancel, Format, requestPermissions, scan } from "@tauri-apps/plugin-barcode-scanner";
import { pickModelFile } from "./lib/modelPicker";
import {
  Boxes, Camera, CircleAlert, Heart, LibraryBig, LoaderCircle, QrCode, Settings2,
  ShieldCheck, Wifi, X,
} from "lucide-react";
import volumIcon from "./assets/volum-icon-transparent.png";
import { ErrorState } from "./components/ErrorState";
import { Brand } from "./components/Brand";
import { QrScannerOverlay } from "./components/QrScannerOverlay";
import type { LibraryView, Tab } from "./features/library/LibraryScreen";
import { clearCredential, loadCredential, prepareCredentialStore, saveCredential } from "./lib/credentials";
import { clearOfflineProjects, listOfflineManifests, refreshOfflineLibrary } from "./lib/offline";
import { clearMediaCache } from "./lib/mediaCache";
import { demoCredential, isDemoCredential } from "./lib/demo";
import { localizedError, t, useLanguage } from "./lib/i18n";
import {
  removeLocalStl,
  stageOpenedStl,
  stageSelectedStl,
  takeOpenedStls,
  type LocalStlFile,
} from "./lib/localStl";
import { CompanionError, mutateJson, pairWithDesktop, pairingPayloadWithAddress, parsePairingPayload, requestJson, transportForServerUrl, verifyServerIdentity } from "./lib/transport";
import type { Credential, PairingPayload, ServerStatus } from "./types";

const LibraryScreen = lazy(() => import("./features/library/LibraryScreen").then((module) => ({ default: module.LibraryScreen })));
const CollectionsScreen = lazy(() => import("./features/organization/CollectionsScreen").then((module) => ({ default: module.CollectionsScreen })));
const ProjectDetailScreen = lazy(() => import("./features/project/ProjectDetailScreen").then((module) => ({ default: module.ProjectDetailScreen })));
const SettingsScreen = lazy(() => import("./features/settings/SettingsScreen").then((module) => ({ default: module.SettingsScreen })));
const LocalStlPreviewScreen = lazy(() => import("./features/upload/LocalStlPreviewScreen").then((module) => ({ default: module.LocalStlPreviewScreen })));
const UploadScreen = lazy(() => import("./features/upload/UploadScreen").then((module) => ({ default: module.UploadScreen })));

function ScreenFallback() {
  return <main className="launch-screen" role="status"><LoaderCircle className="spin" /><span>{t("Opening…")}</span></main>;
}

export function PairingScreen({ onPaired, onDemo, onCancel }: { onPaired: (credential: Credential) => void; onDemo?: () => void; onCancel?: () => void }) {
  const [manual, setManual] = useState(false);
  const [payloadText, setPayloadText] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [pendingPayload, setPendingPayload] = useState<PairingPayload>();
  const [serverAddress, setServerAddress] = useState("");
  const [acceptPrivateHttp, setAcceptPrivateHttp] = useState(false);
  const scanCanceled = useRef(false);

  const prepareConnection = (value: string) => {
    try {
      const payload = parsePairingPayload(value);
      setPendingPayload(payload);
      setServerAddress(payload.baseUrl);
      setAcceptPrivateHttp(false);
      setError("");
    } catch (reason) {
      setError(localizedError(reason));
    }
  };
  const connect = async (
    payloadToConnect = pendingPayload,
    address = serverAddress,
    showReviewOnFailure = false,
  ) => {
    if (!payloadToConnect) return;
    setBusy(true); setError("");
    try {
      // Open secure storage before sending the one-use secret. A local vault
      // failure must not consume a pairing code on Volum Desktop.
      await prepareCredentialStore();
      const payload = pairingPayloadWithAddress(payloadToConnect, address);
      const credential = await pairWithDesktop(payload);
      await saveCredential(credential);
      onPaired(credential);
    } catch (reason) {
      if (showReviewOnFailure) {
        setPendingPayload(payloadToConnect);
        setServerAddress(address);
        setAcceptPrivateHttp(false);
      }
      setError(localizedError(reason));
    } finally { setBusy(false); }
  };
  const scanCode = async () => {
    scanCanceled.current = false;
    setScanning(true); setError("");
    try {
      const permission = await requestPermissions();
      if (permission !== "granted") throw new Error(t("Camera access is needed to scan the pairing code."));
      if (scanCanceled.current) return;
      const result = await scan({ formats: [Format.QRCode], cameraDirection: "back", windowed: true });
      if (scanCanceled.current) return;
      setScanning(false);
      const payload = parsePairingPayload(result.content);
      if (payload.transport === "private-http") {
        // Keep the explicit trust confirmation for unencrypted private HTTP.
        prepareConnection(result.content);
      } else {
        await connect(payload, payload.baseUrl, true);
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      if (!scanCanceled.current && !/cancel/i.test(message)) setError(localizedError(reason));
    } finally { setScanning(false); }
  };
  const cancelPairingScan = async () => {
    scanCanceled.current = true;
    setScanning(false);
    await cancel().catch(() => undefined);
  };

  return <main className="pairing-screen">
    {onCancel && <button className="pairing-cancel round-button" data-mobile-back aria-label={t("Back to 3D preview")} disabled={busy || scanning} onClick={onCancel}><X /></button>}
    <section className="pairing-intro">
      <div className="pairing-icon-stage" aria-hidden="true"><span /><span /><img src={volumIcon} alt="" /></div>
      <div className="eyebrow">{t("Your private 3D library")}</div>
      <h1>{t("From library")}<br />{t("to workbench.")}</h1>
      <p>{t("Keep project files, photos, parts, and build steps close while you print.")}</p>
    </section>
    <section className="pairing-card">
      <div className="pairing-card__heading"><span><QrCode /></span><div><strong>{t("Connect to your library")}</strong><p>{t("On a NAS, choose Pair device in the server admin. If your computer hosts the library, use Settings → Mobile access.")}</p></div></div>
      {pendingPayload ? <div className="pairing-review">
        <div className="pairing-review__server"><strong>{pendingPayload.serverName}</strong><span>{t("Verify the address before connecting")}</span></div>
        <label><span>{t("Server address")}</span><input value={serverAddress} disabled={busy} autoCapitalize="off" autoCorrect="off" onChange={(event) => { setServerAddress(event.target.value); setAcceptPrivateHttp(false); }} /></label>
        {(() => {
          try {
            const transport = transportForServerUrl(serverAddress, pendingPayload);
            if (transport === "https") return <div className="connection-security is-secure"><ShieldCheck />{t("HTTPS protects this connection.")}</div>;
            if (transport === "tailscale-http") return <div className="connection-security is-secure"><ShieldCheck />{t("Tailscale protects this private connection.")}</div>;
            return <label className="private-http-confirm"><input type="checkbox" checked={acceptPrivateHttp} onChange={(event) => setAcceptPrivateHttp(event.target.checked)} /><span><strong>{t("Trust this private HTTP connection")}</strong><small>{t("Volum will rely on your private network or VPN for encryption. Public HTTP is blocked.")}</small></span></label>;
          } catch { return <div className="connection-security is-error"><CircleAlert />{t("Enter a valid server origin.")}</div>; }
        })()}
        <button className="button button--primary button--large" disabled={busy || (() => { try { return transportForServerUrl(serverAddress, pendingPayload) === "private-http" && !acceptPrivateHttp; } catch { return true; } })()} onClick={() => void connect()}>{busy ? <LoaderCircle className="spin" /> : <Wifi />}{t("Verify and connect")}</button>
        <button className="text-button" data-mobile-back disabled={busy} onClick={() => setPendingPayload(undefined)}>{t("Scan a different code")}</button>
      </div> : manual ? <div className="manual-pairing">
        <label><span>{t("Pairing data")}</span><textarea value={payloadText} onChange={(event) => setPayloadText(event.target.value)} placeholder={t("Paste the server’s pairing data")} autoCapitalize="off" autoCorrect="off" /></label>
        <button className="button button--primary button--large" disabled={busy || !payloadText.trim()} onClick={() => prepareConnection(payloadText)}><Wifi />{t("Review connection")}</button>
        <button className="text-button" data-mobile-back onClick={() => setManual(false)}>{t("Use the camera instead")}</button>
      </div> : <div className="pairing-actions">
        <button className="button button--primary button--large" disabled={busy || scanning} onClick={() => void scanCode()}>{busy || scanning ? <LoaderCircle className="spin" /> : <QrCode />}{t(busy ? "Connecting…" : "Scan pairing code")}</button>
        <button className="text-button" disabled={busy || scanning} onClick={() => setManual(true)}>{t("Enter pairing data manually")}</button>
        {onDemo && <button id="store-demo" className="demo-button" disabled={busy || scanning} onClick={onDemo}><LibraryBig />{t("Explore the demo library")}</button>}
      </div>}
      {error && <div className="error-banner" role="alert"><CircleAlert size={17} /><span>{error}</span></div>}
      <footer><ShieldCheck size={15} /><span><strong>{t("Private by design")}</strong>{t("No account, cloud, or public relay.")}</span></footer>
    </section>
    {scanning && <QrScannerOverlay title={t("Scan the pairing code")} instructions={t("Point the camera at the code on the server or computer hosting your library.")} onCancel={() => void cancelPairingScan()} />}
  </main>;
}

export function CompanionApp({ credential, initialProjectId, onInitialProjectOpened, onCredentialChange, onUnpair, onPreviewStl, verified, onVerified, onRevoked }: { credential: Credential; initialProjectId?: string; onInitialProjectOpened?: () => void; onCredentialChange: (credential: Credential) => void; onUnpair: () => void; onPreviewStl: (filePath: string, filename: string) => Promise<void>; verified: boolean; onVerified: (baseUrl: string) => void; onRevoked: () => void }) {
  const queryClient = useQueryClient();
  const observedRevision = useRef("");
  const refresh = useRef({ busy: false, revision: "", retryAt: 0 });
  const [syncFailed, setSyncFailed] = useState(false);
  const [tab, setTab] = useState<Tab>("library");
  const [projectId, setProjectId] = useState<string | undefined>(initialProjectId);
  const [returnView, setReturnView] = useState<LibraryView>();
  const [checkingIdentity, setCheckingIdentity] = useState(false);
  const visible = useSyncExternalStore(focusManager.subscribe, () => focusManager.isFocused());
  const pollServer = visible && !isDemoCredential(credential);
  const status = useQuery({
    queryKey: ["status", credential.baseUrl],
    queryFn: () => requestJson<ServerStatus>(credential, "/api/v1/status"),
    enabled: verified,
    refetchInterval: pollServer ? 15_000 : false,
    refetchOnReconnect: true,
  });
  const connected = verified && !status.isError;
  const saved = useQuery({
    queryKey: ["offline-manifests", credential.serverId],
    queryFn: () => listOfflineManifests(credential.serverId),
    enabled: verified && status.isError,
    staleTime: Infinity,
  });
  const noSavedProjects = verified && status.isError && !saved.isPending && !saved.data?.length;
  const invalidateRemoteQueries = useCallback(() => {
    void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "status" && !String(query.queryKey[0]).startsWith("offline-") });
  }, [queryClient]);
  const retryIdentity = useCallback(async () => {
    if (checkingIdentity || isDemoCredential(credential)) return;
    setCheckingIdentity(true);
    try {
      const baseUrl = await verifyServerIdentity(credential.baseUrl, credential.serverId);
      onVerified(baseUrl);
      invalidateRemoteQueries();
    } catch {
      return;
    } finally {
      setCheckingIdentity(false);
    }
  }, [checkingIdentity, credential, invalidateRemoteQueries, onVerified]);
  useEffect(() => {
    const next = status.data?.libraryRevision;
    if (!next) return;
    if (observedRevision.current && observedRevision.current !== next) invalidateRemoteQueries();
    observedRevision.current = next;
  }, [invalidateRemoteQueries, status.data?.libraryRevision]);
  useEffect(() => {
    let timer: number | undefined;
    const updated = (event: Event) => {
      // A manually selected view can fail after this revision was already synced.
      if ((event as CustomEvent).detail?.retryScope) {
        refresh.current.retryAt = Math.min(refresh.current.retryAt, Date.now() + 60_000);
        setSyncFailed(true);
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("offline-") });
      }, 100);
    };
    window.addEventListener("volum-offline-change", updated);
    return () => { window.clearTimeout(timer); window.removeEventListener("volum-offline-change", updated); };
  }, [queryClient]);
  useEffect(() => {
    const revision = status.data?.libraryRevision;
    const run = refresh.current;
    if (!connected || !revision || run.busy || !pollServer) return;
    const key = `${credential.serverId}:${revision}`;
    if (run.revision === key && Date.now() < run.retryAt) return;
    run.busy = true;
    void refreshOfflineLibrary(credential, revision).catch(() => false).then((complete) => {
      run.busy = false;
      run.revision = key;
      run.retryAt = complete ? Infinity : Date.now() + 60_000;
      setSyncFailed(!complete);
    });
  }, [connected, credential, pollServer, status.data?.libraryRevision, status.dataUpdatedAt]);
  useEffect(() => {
    if (status.error instanceof CompanionError && status.error.status === 401) onRevoked();
  }, [onRevoked, status.error]);
  useEffect(() => {
    if (verified || !pollServer || checkingIdentity) return;
    const retryWhenVisible = () => void retryIdentity();
    const interval = window.setInterval(retryWhenVisible, 15_000);
    window.addEventListener("online", retryWhenVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", retryWhenVisible);
    };
  }, [checkingIdentity, pollServer, retryIdentity, verified]);
  useEffect(() => {
    if (initialProjectId) onInitialProjectOpened?.();
  }, [initialProjectId, onInitialProjectOpened]);
  useLayoutEffect(() => {
    if ((projectId || !returnView) && window.scrollY) window.scrollTo(0, 0);
  }, [tab, projectId, returnView]);
  const canWrite = connected && Boolean(status.data?.capabilities.organizationWrites);
  const canUploadPhotos = connected && Boolean(status.data?.capabilities.photoUploads);
  if (projectId) return <Suspense fallback={<ScreenFallback />}>
    <ProjectDetailScreen key={projectId} credential={credential} id={projectId} connected={connected}
      preferredFormat={returnView?.openedId === projectId ? returnView.filters.format : undefined}
      canWrite={canWrite} photosEnabled={canUploadPhotos}
      filesEnabled={connected && Boolean(status.data?.capabilities.fileUploads)}
      onBack={() => setProjectId(undefined)} onOpen={setProjectId} />
  </Suspense>;
  const chooseTab = (next: Tab) => {
    if (next === tab) {
      window.scrollTo(0, 0);
      return;
    }
    setReturnView(undefined);
    setTab(next);
  };
  return <div className={`app-shell ${isDemoCredential(credential) ? "is-demo" : ""}`}>
    {!connected && !noSavedProjects && !isDemoCredential(credential) && <div className="offline-connection-banner" role="status"><span>{t("The server is unreachable. Showing offline copies.")}</span><button className="text-button" disabled={checkingIdentity} onClick={() => void (verified ? status.refetch() : retryIdentity())}>{checkingIdentity ? <LoaderCircle className="spin" /> : t("Try again")}</button></div>}
    <Suspense fallback={<ScreenFallback />}>{tab === "collections" ? <CollectionsScreen credential={credential} canWrite={canWrite} verified={connected} onSelect={(id) => { setReturnView({ filters: { collectionId: id }, scrollY: 0, stripOffset: 0 }); setTab("library"); }} onOpen={setProjectId} /> : tab === "upload" ? <UploadScreen credential={credential} connected={connected} photosEnabled={canUploadPhotos} onOpen={setProjectId} onPreviewStl={onPreviewStl} /> : tab === "settings" ? <SettingsScreen credential={credential} status={connected ? status.data : undefined} syncFailed={syncFailed} onCredentialChange={onCredentialChange} onRefresh={() => status.refetch()} onUnpair={onUnpair} /> : noSavedProjects ? <main className="library-screen"><ErrorState error={status.error} retrying={status.isFetching} onRetry={() => void status.refetch()} /></main> : <LibraryScreen key={tab} credential={credential} tab={tab} verified={connected}
      nurbEnabled={status.data?.capabilities.nurbProjects === true}
      initialView={returnView} onOpen={(id, view) => { setReturnView(view); setProjectId(id); }} />}</Suspense>
    <nav className="bottom-nav">{([
      ["library", "Library", LibraryBig], ["favorites", "Favorites", Heart], ["upload", "Capture", Camera], ["collections", "Collections", Boxes], ["settings", "Settings", Settings2]
    ] as Array<[Tab, string, typeof LibraryBig]>).map(([id, label, Icon]) => <button id={`nav-${id}`} key={id} aria-current={tab === id ? "page" : undefined} className={tab === id ? "is-active" : ""} onClick={() => chooseTab(id)}><Icon size={20} fill={id === "favorites" && tab === id ? "currentColor" : "none"} /><span>{t(label)}</span></button>)}</nav>
  </div>;
}

export function App() {
  useLanguage();
  const queryClient = useQueryClient();
  const [credential, setCredential] = useState<Credential>();
  const [verified, setVerified] = useState(false);
  const [revokedCredential, setRevokedCredential] = useState<Credential>();
  const [unverifiedCredential, setUnverifiedCredential] = useState<Credential>();
  const [verificationError, setVerificationError] = useState("");
  const [loading, setLoading] = useState(true);
  const [localFile, setLocalFile] = useState<LocalStlFile>();
  const localFileRef = useRef<LocalStlFile | undefined>(undefined);
  const [stagingLocalFile, setStagingLocalFile] = useState(false);
  const [incomingError, setIncomingError] = useState("");
  const [pairingForLocalFile, setPairingForLocalFile] = useState(false);
  const [resumeLocalSave, setResumeLocalSave] = useState(false);
  const [initialProjectId, setInitialProjectId] = useState<string>();
  const drainRunning = useRef(false);
  const verifySavedCredential = useCallback(async (saved: Credential) => {
    setLoading(true); setVerificationError("");
    try {
      const baseUrl = isDemoCredential(saved)
        ? saved.baseUrl
        : await verifyServerIdentity(saved.baseUrl, saved.serverId);
      const verified = { ...saved, baseUrl };
      setUnverifiedCredential(undefined);
      setCredential(verified);
      setVerified(true);
    } catch (reason) {
      const identityMismatch = reason instanceof CompanionError && reason.code === "server_identity_mismatch";
      const manifests = identityMismatch ? [] : await listOfflineManifests(saved.serverId).catch(() => []);
      if (manifests.length > 0) {
        setCredential(saved);
        setVerified(false);
        setUnverifiedCredential(undefined);
        setVerificationError("");
      } else {
        setCredential(undefined);
        setVerified(false);
        setUnverifiedCredential(saved);
        setVerificationError(localizedError(reason));
      }
    } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    void loadCredential()
      .then((saved) => saved ? verifySavedCredential(saved) : undefined)
      .catch((reason) => setVerificationError(localizedError(reason)))
      .finally(() => setLoading(false));
  }, [verifySavedCredential]);
  const forgetUnverifiedCredential = async () => {
    const saved = unverifiedCredential;
    if (saved) {
      await Promise.allSettled([
        clearOfflineProjects(saved.serverId),
        clearMediaCache(saved.serverId),
      ]);
    }
    await clearCredential();
    setUnverifiedCredential(undefined);
    setVerificationError("");
  };
  const forgetRevokedCredential = async () => {
    const saved = revokedCredential;
    if (saved) {
      await Promise.allSettled([
        clearOfflineProjects(saved.serverId),
        clearMediaCache(saved.serverId),
      ]);
    }
    await clearCredential();
    queryClient.clear();
    setRevokedCredential(undefined);
    setCredential(undefined);
    setVerified(false);
  };
  const handleVerified = useCallback((baseUrl: string) => {
    setCredential((current) => {
      if (!current || current.baseUrl === baseUrl) return current;
      const next = { ...current, baseUrl };
      void saveCredential(next).catch(() => undefined);
      return next;
    });
    setVerified(true);
    setUnverifiedCredential(undefined);
    setVerificationError("");
  }, []);
  const handleRevoked = useCallback(() => {
    if (credential) {
      setRevokedCredential(credential);
      setCredential(undefined);
      setVerified(false);
    }
  }, [credential]);
  const replaceLocalFile = useCallback((next: LocalStlFile) => {
    const previous = localFileRef.current;
    localFileRef.current = next;
    setLocalFile(next);
    if (previous && previous.cachePath !== next.cachePath) {
      void removeLocalStl(previous.cachePath).catch(() => undefined);
    }
  }, []);
  const previewSelectedStl = useCallback(async (filePath: string, filename: string) => {
    // Keep the initiating screen mounted so it can report a staging error.
    replaceLocalFile(await stageSelectedStl(filePath, filename));
  }, [replaceLocalFile]);
  const replaceFromPicker = useCallback(() => pickModelFile(previewSelectedStl), [previewSelectedStl]);
  const discardLocalFile = useCallback(() => {
    const current = localFileRef.current;
    localFileRef.current = undefined;
    setLocalFile(undefined);
    setResumeLocalSave(false);
    if (current) void removeLocalStl(current.cachePath).catch(() => undefined);
  }, []);
  useEffect(() => {
    let active = true;
    let unlisten: UnlistenFn | undefined;
    const drain = async () => {
      if (drainRunning.current) return;
      drainRunning.current = true;
      setStagingLocalFile(true);
      try {
        while (active) {
          const opened = await takeOpenedStls();
          if (!opened.length) break;
          for (const item of opened) {
            try {
              const staged = await stageOpenedStl(item.id);
              if (active) replaceLocalFile(staged);
              else await removeLocalStl(staged.cachePath).catch(() => undefined);
            } catch (reason) {
              if (active) setIncomingError(localizedError(reason));
            }
          }
        }
      } catch {
        // The event bridge may be unavailable in browser-only previews.
      } finally {
        drainRunning.current = false;
        if (active) setStagingLocalFile(false);
      }
    };
    void listen("volum://opened-model", () => { void drain(); })
      .then((stop) => {
        if (!active) stop();
        else {
          unlisten = stop;
          void drain();
        }
      })
      .catch(() => { void drain(); });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [replaceLocalFile]);
  const unpair = async () => {
    if (credential && isDemoCredential(credential)) {
      queryClient.clear();
      setCredential(undefined);
      setVerified(false);
      return;
    }
    if (!await confirmAction(t("Unpair this device and remove its cached credentials?"))) return;
    let cacheError = "";
    let revokeError = false;
    if (credential && !isDemoCredential(credential)) {
      if (!verified) {
        revokeError = true;
      } else {
        try {
          await mutateJson<void>(credential, "/api/v1/device", "DELETE");
        } catch {
          revokeError = true;
        }
      }
    }
    if (credential) {
      const results = await Promise.allSettled([
        clearOfflineProjects(credential.serverId),
        clearMediaCache(credential.serverId),
      ]);
      const failure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
      if (failure) cacheError = failure.reason instanceof Error ? failure.reason.message : String(failure.reason);
    }
    await clearCredential();
    queryClient.clear();
    setCredential(undefined);
    setVerified(false);
    const alerts = [
      revokeError ? t("This device was removed locally. Revoke it on the server when you reconnect.") : "",
      cacheError ? t("This device was unpaired, but its offline cache could not be fully removed: {error}", { error: localizedError(cacheError) }) : "",
    ].filter(Boolean);
    if (alerts.length) window.alert(alerts.join("\n\n"));
  };
  let content;
  if (stagingLocalFile && !localFile) {
    content = <main className="local-stl-opening"><Brand /><LoaderCircle className="spin" /><strong>{t("Opening 3D file on this device…")}</strong><span>{t("Nothing is being uploaded.")}</span></main>;
  } else if (localFile && pairingForLocalFile) {
    content = <PairingScreen
      onPaired={(next) => { setCredential(next); setVerified(true); setPairingForLocalFile(false); }}
      onCancel={() => { setPairingForLocalFile(false); setResumeLocalSave(false); }}
    />;
  } else if (localFile) {
    content = <Suspense fallback={<ScreenFallback />}><LocalStlPreviewScreen
      key={localFile.cachePath}
      file={localFile}
      credential={credential}
      startSaving={resumeLocalSave}
      onSavingStarted={() => setResumeLocalSave(false)}
      onDiscard={discardLocalFile}
      onReplace={replaceFromPicker}
      onPair={() => { setResumeLocalSave(true); setPairingForLocalFile(true); }}
      onSaved={(projectId) => { discardLocalFile(); setInitialProjectId(projectId); }}
    /></Suspense>;
  } else if (loading) {
    content = <main className="launch-screen"><Brand /><LoaderCircle className="spin" /></main>;
  } else if (revokedCredential) {
    content = <main className="launch-screen identity-verification-error"><Brand /><CircleAlert /><strong>{t("This device is no longer paired with the server")}</strong><button className="button button--primary" onClick={() => void forgetRevokedCredential()}><Wifi />{t("Pair again")}</button></main>;
  } else if (unverifiedCredential) {
    content = <main className="launch-screen identity-verification-error"><Brand /><CircleAlert /><strong>{t("Server identity could not be verified")}</strong><span>{verificationError}</span><button className="button button--primary" disabled={loading} onClick={() => void verifySavedCredential(unverifiedCredential)}>{loading ? <LoaderCircle className="spin" /> : <Wifi />}{t("Try again")}</button><button className="text-button" disabled={loading} onClick={() => void forgetUnverifiedCredential()}>{t("Forget saved server")}</button></main>;
  } else {
    content = credential
      ? <CompanionApp credential={credential} initialProjectId={initialProjectId} onInitialProjectOpened={() => setInitialProjectId(undefined)} onCredentialChange={setCredential} onUnpair={() => void unpair()} onPreviewStl={previewSelectedStl} verified={verified} onVerified={handleVerified} onRevoked={handleRevoked} />
      : <PairingScreen onPaired={(next) => { setCredential(next); setVerified(true); }} onDemo={() => { setCredential(demoCredential); setVerified(true); }} />;
  }
  return <>{content}{incomingError && <div className="sheet-scrim"><section className="mobile-sheet incoming-file-error" role="alertdialog" aria-modal="true"><header><div><span className="eyebrow">{t("OPEN 3D FILE")}</span><h2>{t("This file could not be opened")}</h2></div><button className="round-button" data-mobile-back aria-label={t("Close")} onClick={() => setIncomingError("")}><X /></button></header><div className="error-banner"><CircleAlert />{incomingError}</div><button className="button button--primary button--large sheet-submit" onClick={() => setIncomingError("")}>{t("Continue")}</button></section></div>}</>;
}
