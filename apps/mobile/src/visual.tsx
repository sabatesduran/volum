import { version as packageVersion } from "../package.json";
import { mockIPC } from "@tauri-apps/api/mocks";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { CompanionApp, PairingScreen } from "./App";
import { LocalStlPreviewScreen } from "./features/upload/LocalStlPreviewScreen";
import { demoCredential, demoJsonResponse } from "./lib/demo";
import { resolveLanguage, setLanguage } from "./lib/i18n";
import { markOriginVerified } from "./lib/transport";
import { visualCredential, visualJsonResponse, visualLocalStlEnvelope, visualMediaEnvelope, visualStatus } from "./visualFixtures";
import type { NurbLibrary } from "./types";
import "@volum/design/tokens.css";
import "@volum/design/primitives.css";
import "./styles.css";
import { installMobileBack } from "./lib/mobileBack";

installMobileBack();

const parameters = new URLSearchParams(window.location.search);
const language = parameters.get("language");
const connectionOffline = parameters.get("connection") === "offline";
const mediaMissing = parameters.get("media") === "missing";
const mediaFailsAfterFirstLoad = parameters.get("media") === "fail-after-first";
const fixtureModel = parameters.get("model") ?? "benchy";
const mediaRequests = new Map<string, number>();
if (language) setLanguage(resolveLanguage(language));

function libraryFixture(path: string) {
  if (!parameters.has("nurb")) return visualJsonResponse(path);
  if (path === "/api/v1/status") return { ...visualStatus, projectCount: 4, capabilities: { ...visualStatus.capabilities, nurbProjects: true } };
  if (path === "/api/v1/nurb/projects") return {
    databaseUnavailable: false,
    projects: [{
      id: "n1", name: "Gearbox", addedAt: "2026-10-28", modifiedAt: "2026-11-02",
      parts: [{ name: "Plate" }, { name: "Pinion", previewId: "render" }],
    }],
    folders: [
      { id: "f1", name: "Workshop tools", parts: ["handle"], models: [
        { id: "project-nasa-wrench", assetId: "asset-nasa-wrench", name: "NASA ISS Ratchet Wrench", extension: "stl", modifiedAt: "2026-10-26" },
      ] },
      { id: "f2", name: "Clips", parts: ["spring"], models: [] },
    ],
  } satisfies NurbLibrary;
  return demoJsonResponse(path);
}

mockIPC((command, payload) => {
  if (command === "plugin:app|version") return packageVersion;
  if (command === "plugin:barcode-scanner|request_permissions") return { camera: "granted" };
  if (command === "plugin:barcode-scanner|scan") return new Promise(() => undefined);
  if (command === "plugin:barcode-scanner|cancel") return undefined;
  if (command === "companion_json_request") {
    if (connectionOffline) throw new Error("Could not reach the Volum server through the selected network.");
    const request = (payload as { request?: { path?: string } } | undefined)?.request;
    const data = libraryFixture(request?.path ?? "");
    return data === undefined
      ? { status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found", message: "Visual fixture not found." } }) }
      : { status: 200, contentType: "application/json", body: JSON.stringify(data) };
  }
  if (command === "companion_media_request") {
    if (connectionOffline) throw new Error("Could not reach the Volum server through the selected network.");
    if (mediaMissing) throw new Error("Volum Desktop returned 404");
    const request = (payload as { request?: { path?: string } } | undefined)?.request;
    const path = request?.path ?? "media";
    const count = mediaRequests.get(path) ?? 0;
    mediaRequests.set(path, count + 1);
    if (mediaFailsAfterFirstLoad && count > 0) throw new Error("This media item is not available");
    return visualMediaEnvelope(path);
  }
  if (command === "companion_preview_local_stl") return visualLocalStlEnvelope(fixtureModel);
  if (command === "companion_take_opened_stls") return [];
  throw new Error(`Unexpected visual fixture command: ${command}`);
});

markOriginVerified(visualCredential.baseUrl, visualCredential.serverId);

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: Infinity } },
});
const screen = parameters.get("screen") ?? "library";

function VisualApp() {
  const [demo, setDemo] = useState(false);
  if (screen === "local-stl") {
    return <LocalStlPreviewScreen
      file={fixtureModel === "flexi-rex"
        ? { cachePath: "/visual/Flexi-Rex-improved.stl", filename: "Flexi-Rex-improved.stl", extension: "stl", byteSize: 745_584 }
        : fixtureModel === "nasa-wrench"
          ? { cachePath: "/visual/NASA-Wrench.stl", filename: "NASA-Wrench.stl", extension: "stl", byteSize: 728_284 }
          : fixtureModel === "stealthburner"
            ? { cachePath: "/visual/Voron-Stealthburner-main-body.stl", filename: "Voron-Stealthburner-main-body.stl", extension: "stl", byteSize: 5_740_284 }
            : { cachePath: "/visual/3DBenchy.stl", filename: "3DBenchy.stl", extension: "stl", byteSize: 11_285_384 }}
      credential={visualCredential}
      onSavingStarted={() => undefined}
      onDiscard={() => undefined}
      onReplace={async () => undefined}
      onPair={() => undefined}
      onSaved={() => undefined}
    />;
  }
  if (screen === "pairing" && !demo) {
    return <PairingScreen onPaired={() => undefined} onDemo={() => setDemo(true)} />;
  }
  const credential = demo ? demoCredential : visualCredential;
  return <CompanionApp credential={credential} onCredentialChange={() => undefined} onUnpair={() => setDemo(false)} onPreviewStl={async () => undefined} verified onVerified={() => undefined} onRevoked={() => undefined} />;
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <VisualApp />
  </QueryClientProvider>,
);
