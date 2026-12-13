import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Boxes, Camera, Check, ChevronDown, CircleAlert, Cloud, Copy, ExternalLink, Globe2, KeyRound, Laptop, LoaderCircle, PencilLine, QrCode, Settings2, ShieldCheck, Smartphone, Trash2, Wifi, WifiOff } from "lucide-react";
import QRCode from "qrcode";
import { Dialog } from "../../components/Dialog";
import { ExperimentalBadge } from "../../components/ExperimentalBadge";
import { formatDate } from "../../lib/format";
import { t } from "../../lib/i18n";
import { api } from "../../lib/tauri/api";
import type { CompanionPairingInfo, CompanionStatus } from "../../types";

function serverOrigin(value: string) {
  try {
    const url = new URL(value.trim());
    if (!/^https?:\/\//i.test(value.trim()) || url.username || url.password || url.port === "0" || url.pathname !== "/" || url.search || url.hash) return;
    if (url.protocol === "http:" && /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)
      && !/^(?:10|127|192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(url.hostname)) return;
    return url;
  } catch {
    return;
  }
}

function PairingDialog({ pairing, onClose }: { pairing: CompanionPairingInfo; onClose: () => void }) {
  const [qrUrl, setQrUrl] = useState("");
  const [qrFailed, setQrFailed] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "address" | "payload" | "failed" | "manual">("idle");
  const [remaining, setRemaining] = useState(0);
  const [baseUrl, setBaseUrl] = useState(pairing.baseUrl);

  const editedPayload = useMemo(() => {
    try {
      const url = serverOrigin(baseUrl);
      if (!url) return "";
      const payload = JSON.parse(pairing.qrPayload) as Record<string, unknown>;
      payload.baseUrl = url.origin;
      payload.transport = url.protocol === "https:" ? "https" : pairing.transport === "tailscale-http" && url.origin === pairing.baseUrl ? "tailscale-http" : "private-http";
      return JSON.stringify(payload);
    } catch {
      return "";
    }
  }, [baseUrl, pairing.baseUrl, pairing.qrPayload, pairing.transport]);

  useEffect(() => {
    let cancelled = false;
    setQrUrl("");
    setQrFailed(false);
    if (!editedPayload) return;
    void QRCode.toDataURL(editedPayload, {
      width: 280,
      margin: 2,
      color: { dark: "#191916", light: "#fffefb" },
      errorCorrectionLevel: "M"
    }).then((url) => { if (!cancelled) setQrUrl(url); })
      .catch(() => { if (!cancelled) setQrFailed(true); });
    return () => { cancelled = true; };
  }, [editedPayload]);

  useEffect(() => {
    if (copyStatus !== "address" && copyStatus !== "payload") return;
    const timer = window.setTimeout(() => setCopyStatus("idle"), 1_500);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);

  useEffect(() => {
    const expires = Date.parse(pairing.expiresAt);
    let timer: number | undefined;
    const update = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const seconds = Math.max(0, Math.ceil((expires - Date.now()) / 1_000));
      setRemaining(seconds);
      if (seconds > 0) timer = window.setTimeout(update, 1_000);
    };
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [pairing.expiresAt]);

  const time = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
  const copy = async (target: "address" | "payload") => {
    try {
      await navigator.clipboard.writeText(target === "payload" ? editedPayload : baseUrl.trim());
      setCopyStatus(target);
    } catch {
      setCopyStatus(target === "payload" ? "manual" : "failed");
    }
  };

  return (
    <Dialog
      title={t("Pair a device")}
      subtitle={t("Scan this code on your phone or copy the pairing data to another Desktop.")}
      onClose={onClose}
      size="medium"
    >
      <div className="companion-pairing">
        <div className={`companion-pairing__code ${remaining === 0 ? "is-expired" : ""}`}>
          {!editedPayload || qrFailed ? <CircleAlert size={28} /> : qrUrl ? <img src={qrUrl} alt={t("Companion pairing QR code")} /> : <LoaderCircle className="spin" size={28} />}
          {remaining === 0 && <span>{t("Pairing code expired")}</span>}
        </div>
        <div className="companion-pairing__details">
          <div><span>{t("Desktop")}</span><strong>{pairing.serverName}</strong></div>
          <label className="companion-pairing__address"><span>{t("Connection address")}</span><input value={baseUrl} onChange={(event) => { setBaseUrl(event.target.value); setCopyStatus("idle"); }} autoCapitalize="off" autoCorrect="off" /></label>
          <div><span>{t("Expires in")}</span><strong>{time}</strong></div>
        </div>
        {!editedPayload && <div className="form-error" role="alert">{t("Enter a complete HTTP or HTTPS server origin.")}</div>}
        {qrFailed && <div className="form-error" role="alert">{t("Couldn’t create the QR code. Check the address and try again.")}</div>}
        {copyStatus === "failed" && <div className="form-error" role="alert">{t("Select the address above and copy it manually.")}</div>}
        <div className="companion-pairing__actions">
          <button className="button button--quiet" disabled={!editedPayload} onClick={() => void copy("address")}>
            {copyStatus === "address" ? <Check size={15} /> : <Copy size={15} />}
            {t(copyStatus === "address" ? "Copied" : "Copy address")}
          </button>
          <button className="button button--primary" disabled={!editedPayload || !remaining} onClick={() => void copy("payload")}>
            {copyStatus === "payload" ? <Check size={15} /> : <Copy size={15} />}
            {t(copyStatus === "payload" ? "Copied" : "Copy pairing data")}
          </button>
        </div>
        {copyStatus === "manual" && remaining > 0 && <textarea readOnly aria-label={t("Copy pairing data")} value={editedPayload} onFocus={(event) => event.target.select()} />}
        <p className="settings-footnote">{t("The QR code contains a one-time secret. It stops working after one successful pairing or five minutes.")}</p>
        <p className="settings-footnote"><ShieldCheck size={14} />{baseUrl.trim().startsWith("https://") ? t("HTTPS protects this connection.") : pairing.transport === "tailscale-http" && baseUrl.trim() === pairing.baseUrl ? t("Tailscale protects this private HTTP connection.") : t("Private HTTP relies on your network or VPN for encryption.")}</p>
      </div>
    </Dialog>
  );
}

export function CompanionSettings() {
  const queryClient = useQueryClient();
  const [pairing, setPairing] = useState<CompanionPairingInfo>();
  const [error, setError] = useState("");
  const [networkMode, setNetworkMode] = useState<CompanionStatus["networkMode"]>("embedded-tailscale");
  const [bindAddress, setBindAddress] = useState("");
  const [publicUrl, setPublicUrl] = useState("");
  const [tailnetHostname, setTailnetHostname] = useState("volum");
  const [tailnetAuthKey, setTailnetAuthKey] = useState("");
  const { data: status, isLoading, error: statusError, refetch } = useQuery({
    queryKey: ["companion-status"],
    queryFn: api.companionStatus,
    refetchInterval: (query) => {
      const state = query.state.data?.tailnetState;
      return state === "connecting" || state === "needs-login" ? 2_000 : 15_000;
    }
  });
  const toggle = useMutation({
    networkMode: "always",
    mutationFn: (enabled: boolean) => api.setCompanionEnabled(enabled),
    onSuccess: (next) => { queryClient.setQueryData(["companion-status"], next); setError(next.lastError ?? ""); },
    onError: (reason) => setError(reason instanceof Error ? reason.message : String(reason))
  });
  const writeToggle = useMutation({
    networkMode: "always",
    mutationFn: (enabled: boolean) => api.setCompanionOrganizationWrites(enabled),
    onSuccess: (next) => { queryClient.setQueryData(["companion-status"], next); setError(""); },
    onError: (reason) => setError(reason instanceof Error ? reason.message : String(reason))
  });
  const photoToggle = useMutation({
    networkMode: "always",
    mutationFn: (enabled: boolean) => api.setCompanionPhotoUploads(enabled),
    onSuccess: (next) => { queryClient.setQueryData(["companion-status"], next); setError(""); },
    onError: (reason) => setError(reason instanceof Error ? reason.message : String(reason))
  });
  const nurbToggle = useMutation({
    networkMode: "always",
    mutationFn: (enabled: boolean) => api.setCompanionShareNurb(enabled),
    onSuccess: (next) => { queryClient.setQueryData(["companion-status"], next); setError(""); },
    onError: (reason) => setError(reason instanceof Error ? reason.message : String(reason))
  });
  const savedNetworkMode = status?.networkMode;
  const savedBindAddress = status?.bindAddress;
  const savedPublicUrl = status?.publicUrl;
  const savedTailnetHostname = status?.tailnetHostname;
  useEffect(() => {
    if (!savedNetworkMode) return;
    setNetworkMode(savedNetworkMode);
    setBindAddress(savedBindAddress ?? "");
    setPublicUrl(savedPublicUrl ?? "");
    setTailnetHostname(savedTailnetHostname || "volum");
  }, [savedNetworkMode, savedBindAddress, savedPublicUrl, savedTailnetHostname]);
  const openTailnetSignIn = (url: string) => {
    void api.openExternal(url).catch(() => setError(t("Could not open the browser. Try opening Tailscale sign-in again.")));
  };
  const tunnel = networkMode === "cloudflare-tunnel";
  const origin = serverOrigin(publicUrl);
  const networkMutation = useMutation({
    networkMode: "always",
    mutationFn: () => api.setCompanionNetwork(networkMode, networkMode === "custom" ? bindAddress : undefined, networkMode === "custom" || tunnel ? publicUrl : undefined, networkMode === "embedded-tailscale" ? tailnetHostname : undefined),
    onSuccess: (next) => {
      queryClient.setQueryData(["companion-status"], next);
      setError(next.lastError ?? "");
      if (next.tailnetAuthUrl) openTailnetSignIn(next.tailnetAuthUrl);
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : String(reason))
  });
  const tailnetSignIn = useMutation({
    networkMode: "always",
    gcTime: 0,
    mutationFn: ({ hostname, authKey }: { hostname: string; authKey?: string }) => api.beginCompanionTailnetSignIn(hostname, authKey),
    onSuccess: (next) => {
      queryClient.setQueryData(["companion-status"], next);
      setError(next.lastError ?? "");
      if (next.tailnetAuthUrl) openTailnetSignIn(next.tailnetAuthUrl);
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : String(reason))
  });
  const tailnetSignOut = useMutation({
    networkMode: "always",
    mutationFn: api.signOutCompanionTailnet,
    onSuccess: (next) => { queryClient.setQueryData(["companion-status"], next); setError(""); },
    onError: (reason) => setError(reason instanceof Error ? reason.message : String(reason))
  });
  const networkEdited = status && (networkMode !== status.networkMode ||
    (networkMode === "embedded-tailscale" && tailnetHostname !== (status.tailnetHostname || "volum")) ||
    (tunnel && publicUrl !== (status.publicUrl ?? "")) ||
    (networkMode === "custom" && (bindAddress !== (status.bindAddress ?? "") || publicUrl !== (status.publicUrl ?? ""))));
  const networkBusy = !status || writeToggle.isPending || photoToggle.isPending || nurbToggle.isPending || toggle.isPending || networkMutation.isPending || tailnetSignIn.isPending || tailnetSignOut.isPending;
  const canStartTailnet = status?.tailnetAvailable && (!status.enabled || status.networkMode !== "embedded-tailscale" || status.tailnetState === "signed-out" || status.tailnetState === "stopped" || status.tailnetState === "error");
  const failure = error || (statusError instanceof Error ? statusError.message : statusError) || status?.lastError;
  const pendingSignIn = status?.tailnetState === "needs-login";
  const signInUrl = pendingSignIn ? status?.tailnetAuthUrl : undefined;
  const connecting = tailnetSignIn.isPending || status?.tailnetState === "connecting";
  const needsAttention = Boolean(failure || status?.enabled);
  const connection = isLoading ? {
    icon: LoaderCircle, tone: "is-connecting", title: t("Checking…"), detail: "",
  } : connecting ? {
    icon: LoaderCircle, tone: "is-connecting", title: t("Connecting to Tailscale…"), detail: t("Waiting for Tailscale to assign this Desktop an address."),
  } : status?.running ? {
    icon: Wifi, tone: "is-running", title: t(status.networkMode === "cloudflare-tunnel" ? "Local listener ready" : "Available on your selected network"),
    detail: status.networkMode === "cloudflare-tunnel" ? t("Check the tunnel from another device before pairing.") : t(status.transport === "https" ? "Protected by HTTPS and a Volum device token." : status.transport === "tailscale-http" ? "Protected by Tailscale and a Volum device token." : "Protected by your private network or VPN and a Volum device token."),
  } : pendingSignIn ? {
    icon: ExternalLink, tone: "is-pending", title: t("Finish signing in to Tailscale"), detail: t("Approve this Desktop in your browser, then return here to pair your phone."),
  } : needsAttention ? {
    icon: CircleAlert, tone: "is-error", title: t("Needs attention"), detail: failure || t("Check the selected network and try connecting again."),
  } : {
    icon: WifiOff, tone: "is-off", title: t("Off"), detail: t("Turn on access while Volum Desktop is running to connect your phone."),
  };
  const StatusIcon = connection.icon;

  const [deviceBusy, setDeviceBusy] = useState(false);
  const pairDevice = async () => {
    setDeviceBusy(true);
    setError("");
    try { setPairing(await api.createCompanionPairing()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setDeviceBusy(false); }
  };
  const revoke = async (deviceId: string, name: string) => {
    if (!window.confirm(t("Revoke access for {name}?", { name }))) return;
    setDeviceBusy(true); setError("");
    try {
      const next = await api.revokeCompanionDevice(deviceId);
      queryClient.setQueryData(["companion-status"], next);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setDeviceBusy(false); }
  };

  return (
    <section className="settings-section" id="companion">
      <div className="settings-section__header">
        <div><h2>{t("Mobile access")} <ExperimentalBadge /></h2><p>{t("Let iPhone, iPad, or Android connect to this Desktop’s library through Tailscale, another private network, or HTTPS.")}</p></div>
        <button
          className={`settings-switch ${status?.enabled ? "is-on" : ""}`}
          role="switch"
          aria-label={t("Mobile access")}
          aria-checked={Boolean(status?.enabled)}
          disabled={isLoading || networkBusy || deviceBusy || (!status?.enabled && (networkEdited || (status?.networkMode === "embedded-tailscale" && !status.tailnetAvailable)))}
          onClick={() => {
            if (!status?.enabled && status?.networkMode === "embedded-tailscale") tailnetSignIn.mutate({ hostname: status.tailnetHostname });
            else toggle.mutate(!status?.enabled);
          }}
        ><span /></button>
      </div>
      <div className={`companion-status ${connection.tone}`}>
        <span className="companion-status__icon" aria-hidden="true"><StatusIcon size={18} className={connection.tone === "is-connecting" ? "spin" : undefined} /></span>
        <div role="status"><strong>{connection.title}</strong>{connection.detail && <small>{connection.detail}</small>}{status?.running && status.baseUrl && <code>{status.baseUrl}</code>}</div>
        {statusError && <button className="button button--quiet" onClick={() => void refetch()}>{t("Retry")}</button>}
        {signInUrl && <button className="button button--quiet" disabled={networkBusy} onClick={() => openTailnetSignIn(signInUrl)}><ExternalLink size={14} />{t("Reopen sign-in")}</button>}
      </div>
      <div className="companion-network">
        <div className="companion-network__heading"><h3>{t("Connection network")}</h3><p>{t("Choose how paired devices reach this library.")}</p></div>
        <div className="companion-network__modes" role="radiogroup" aria-label={t("Connection network")}>
          <button disabled={networkBusy || !status?.tailnetAvailable} className={networkMode === "embedded-tailscale" ? "is-active" : ""} role="radio" aria-checked={networkMode === "embedded-tailscale"} onClick={() => setNetworkMode("embedded-tailscale")}><ShieldCheck size={16} /><span><strong>{t("Tailscale")}</strong><small>{t("Built in")}</small></span></button>
          <button disabled={networkBusy} className={networkMode === "system-tailscale" ? "is-active" : ""} role="radio" aria-checked={networkMode === "system-tailscale"} onClick={() => { setNetworkMode("system-tailscale"); setTailnetAuthKey(""); }}><Wifi size={16} /><span><strong>{t("System Tailscale")}</strong><small>{t("Detect installed app")}</small></span></button>
          <button disabled={networkBusy} className={tunnel ? "is-active" : ""} role="radio" aria-checked={tunnel} onClick={() => { setNetworkMode("cloudflare-tunnel"); setTailnetAuthKey(""); }}><Cloud size={16} /><span><strong>Cloudflare Tunnel</strong><small>{t("Local connector")}</small></span></button>
          <button disabled={networkBusy} className={networkMode === "custom" ? "is-active" : ""} role="radio" aria-checked={networkMode === "custom"} onClick={() => { setNetworkMode("custom"); setTailnetAuthKey(""); }}><Globe2 size={16} /><span><strong>{t("Custom")}</strong><small>{t("Direct URL, LAN or VPN")}</small></span></button>
        </div>
        {networkMode === "embedded-tailscale" && <div className="companion-network__panel">
          {!status?.tailnetAvailable && <p>{t("Embedded Tailscale is not available in this build. Use System Tailscale or Custom instead.")}</p>}
          {status?.tailnetAvailable && <>
            {canStartTailnet && <div className="companion-network__enrollment">
              <div><span className="companion-network__badge">{t("Recommended")}</span><p>{t("Authorize this Desktop in your browser to connect it to your tailnet.")}</p></div>
              <button className="button button--primary" disabled={networkBusy || !tailnetHostname.trim()} onClick={() => { setTailnetAuthKey(""); tailnetSignIn.mutate({ hostname: tailnetHostname }); }}><ExternalLink size={15} />{t("Sign in with browser")}</button>
            </div>}
            {status.networkMode === "embedded-tailscale" && status.tailnetState === "connected" && <div className="companion-network__enrollment">
              <p>{t("Volum joins your tailnet as its own private device. Tailscale encrypts the connection.")}</p>
              <button className="button button--quiet" disabled={networkBusy} onClick={() => { if (window.confirm(t("Sign Volum out of Tailscale? Paired devices will lose this route."))) tailnetSignOut.mutate(); }}><WifiOff size={15} />{t("Sign out of Tailscale")}</button>
            </div>}
            {(canStartTailnet || pendingSignIn) && <details className="companion-network__disclosure" onToggle={(event) => { if (!event.currentTarget.open) setTailnetAuthKey(""); }}>
              <summary><KeyRound size={15} />{t("Use an auth key")}<ChevronDown size={14} /></summary>
              <div className="companion-network__key">
                <label><span>{t("Tailscale auth key")}</span><input type="password" value={tailnetAuthKey} disabled={networkBusy} onChange={(event) => setTailnetAuthKey(event.target.value)} autoComplete="off" /></label>
                <button className="button button--quiet" disabled={networkBusy || !tailnetHostname.trim() || !tailnetAuthKey.trim()} onClick={() => {
                  const authKey = tailnetAuthKey;
                  setTailnetAuthKey("");
                  tailnetSignIn.mutate({ hostname: tailnetHostname, authKey }, { onSettled: () => tailnetSignIn.reset() });
                }}>{t("Connect using auth key")}</button>
              </div>
            </details>}
            <details className="companion-network__disclosure">
              <summary><Settings2 size={15} />{t("Advanced settings")}<ChevronDown size={14} /></summary>
              <label className="companion-network__hostname"><span>{t("Preferred Tailscale hostname")}</span><input value={tailnetHostname} onChange={(event) => setTailnetHostname(event.target.value.toLowerCase())} placeholder="volum" autoCapitalize="off" autoCorrect="off" /></label>
            </details>
          </>}
        </div>}
        {networkMode === "system-tailscale" && <div className="companion-network__panel">
          <p className="companion-network__hint"><Wifi size={15} />{t("Use the Tailscale app already installed and signed in on this computer.")}</p>
        </div>}
        {tunnel && <div className="companion-network__panel companion-network__fields">
          <label><span>{t("Local service for cloudflared")}</span><input readOnly value="http://127.0.0.1:43821" onFocus={(event) => event.target.select()} /></label>
          <label><span>{t("Public HTTPS address")}</span><input type="url" value={publicUrl} onChange={(event) => setPublicUrl(event.target.value)} placeholder="https://volum.example.com" autoCapitalize="off" autoCorrect="off" /></label>
          <p className="companion-network__hint"><Cloud size={15} />{t("Run cloudflared on this computer and route the public hostname to the local service. Volum does not start the tunnel.")}</p>
          {publicUrl.trim() && origin?.protocol !== "https:" && <p className="companion-network__hint form-error" role="alert">{t("Enter an HTTPS origin without a path, query or credentials.")}</p>}
        </div>}
        {networkMode === "custom" && <div className="companion-network__panel companion-network__fields">
          <label><span>{t("Listen on this private IP")}</span><input value={bindAddress} onChange={(event) => setBindAddress(event.target.value)} placeholder="192.168.1.20" autoCapitalize="off" autoCorrect="off" /></label>
          <label><span>{t("Address clients will use")}</span><input value={publicUrl} onChange={(event) => setPublicUrl(event.target.value)} placeholder="https://volum.example.com" autoCapitalize="off" autoCorrect="off" /></label>
          <p className="companion-network__hint"><ShieldCheck size={14} />{publicUrl.trim().startsWith("https://") ? t("HTTPS protects this connection.") : t("Private HTTP relies on your network or VPN for encryption. Public HTTP is blocked.")}</p>
        </div>}
        {networkMode === "custom" && publicUrl.trim() && !origin && <p role="alert" className="form-error">{t("Enter a complete HTTP or HTTPS server origin.")}</p>}
        <div className="companion-network__actions">
          {networkEdited ? <span>{t("Save changes to use this network.")}</span> : networkMutation.isSuccess && !failure && <span role="status">{t("Network settings saved.")}</span>}
          <button className="button button--quiet" disabled={networkBusy || !networkEdited || (networkMode === "embedded-tailscale" && (!status?.tailnetAvailable || !tailnetHostname.trim())) || (tunnel && origin?.protocol !== "https:") || (networkMode === "custom" && (!bindAddress.trim() || !origin))} onClick={() => networkMutation.mutate()}>{networkMutation.isPending ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />}{t("Save network settings")}</button></div>
      </div>
      {status?.enabled && <div className="companion-permission">
        <span className="companion-permission__icon"><PencilLine size={17} /></span>
        <div><strong>{t("Allow organization changes")}</strong><small>{t("Let paired mobile devices edit project names, notes, favorites, tags, collections, and documentation.")}</small></div>
        <button
          className={`settings-switch ${status.organizationWrites ? "is-on" : ""}`}
          role="switch"
          aria-label={t("Allow organization changes")}
          aria-checked={status.organizationWrites}
          disabled={networkBusy}
          onClick={() => writeToggle.mutate(!status.organizationWrites)}
        ><span /></button>
      </div>}
      {status?.enabled && <div className="companion-permission">
        <span className="companion-permission__icon"><Camera size={17} /></span>
        <div><strong>{t("Allow photo uploads")}</strong><small>{t("Let paired mobile devices add project photos without granting other organization changes.")}</small></div>
        <button
          className={`settings-switch ${status.photoUploads ? "is-on" : ""}`}
          role="switch"
          aria-label={t("Allow photo uploads")}
          aria-checked={status.photoUploads}
          disabled={networkBusy}
          onClick={() => photoToggle.mutate(!status.photoUploads)}
        ><span /></button>
      </div>}
      {status?.enabled && <div className="companion-permission">
        <span className="companion-permission__icon"><Boxes size={17} /></span>
        <div><strong>{t("Share Nurb projects")}</strong><small>{t("Let paired devices see project and part names, saved previews and linked exports from your local Nurb library. Source code stays on this computer.")}</small></div>
        <button
          className={`settings-switch ${status.shareNurb ? "is-on" : ""}`}
          role="switch"
          aria-label={t("Share Nurb projects")}
          aria-checked={status.shareNurb}
          disabled={networkBusy}
          onClick={() => nurbToggle.mutate(!status.shareNurb)}
        ><span /></button>
      </div>}
      {failure && connection.tone !== "is-error" && <div className="form-error" role="alert">{failure}</div>}
      {status?.enabled && <div className="companion-actions"><button className="button button--primary" disabled={!status.running || networkBusy || deviceBusy || networkEdited} onClick={() => void pairDevice()}><QrCode size={16} />{t("Pair a device")}</button><span><ShieldCheck size={14} />{t(status.networkMode === "cloudflare-tunnel" ? "Via Cloudflare Tunnel" : "No Volum cloud or relay")}</span></div>}
      {status?.devices.length ? <div className="companion-devices">
        <div className="settings-subheading"><h3>{t("Paired devices")}</h3><p>{t("Revoke a device at any time. Access stops on its next request.")}</p></div>
        {status.devices.map((device) => <div className="companion-device" key={device.id}>
          <span className="companion-device__icon">{device.platform.toLowerCase().includes("desktop") ? <Laptop size={18} /> : <Smartphone size={18} />}</span>
          <div><strong>{device.name}</strong><small>{device.platform} · {device.lastSeenAt ? t("Last connected {date}", { date: formatDate(device.lastSeenAt) }) : t("Not connected yet")}</small></div>
          <button className="icon-button" disabled={networkBusy || deviceBusy} onClick={() => void revoke(device.id, device.name)} aria-label={t("Revoke {name}", { name: device.name })}><Trash2 size={15} /></button>
        </div>)}
      </div> : status?.enabled && <div className="companion-empty"><Smartphone size={20} /><span><strong>{t("No paired devices")}</strong><small>{t("Pair your phone to start browsing this library.")}</small></span></div>}
      <p className="settings-footnote">{t(networkMode === "embedded-tailscale" ? "The built-in Tailscale connection listens only inside your tailnet." : networkMode === "system-tailscale" ? "System Tailscale listens only on this computer’s installed Tailscale address." : tunnel ? "Clients need direct API access. Browser sign-in pages from Cloudflare Access are unsupported." : "Custom mode listens only on the private IP you choose and advertises the separate client address above.")} {t("Keep Volum running. Use HTTPS outside a private network.")}</p>
      {pairing && <PairingDialog pairing={pairing} onClose={() => setPairing(undefined)} />}
    </section>
  );
}
