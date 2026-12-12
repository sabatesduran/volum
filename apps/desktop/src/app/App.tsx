import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sidebar } from "../components/Sidebar";
import { Topbar } from "../components/Topbar";
import { Onboarding } from "../components/Onboarding";
import { IndexStatus } from "../components/IndexStatus";
import { NurbProvider } from "../features/nurb/NurbProvider";
import { LibraryView } from "../features/library/LibraryView";
import { useServerSync } from "../features/mirror/useServerSync";
import { api, onBackendEvent } from "../lib/tauri/api";
import { RemoteOfflineScreen } from "../features/settings/RemoteConnection";
import { t } from "../lib/i18n";
import { useAppStore } from "./store";
import { useShallow } from "zustand/react/shallow";

const ModelDetailView = lazy(() => import("../features/model-detail/ModelDetailView").then((module) => ({ default: module.ModelDetailView })));
const SettingsView = lazy(() => import("../features/settings/SettingsView").then((module) => ({ default: module.SettingsView })));
const NewCollectionDialog = lazy(() => import("../components/NewCollectionDialog").then((module) => ({ default: module.NewCollectionDialog })));
const ImportProjectPackageDialog = lazy(() => import("../components/ImportProjectPackageDialog").then((module) => ({ default: module.ImportProjectPackageDialog })));
const NewProjectDialog = lazy(() => import("../components/NewProjectDialog").then((module) => ({ default: module.NewProjectDialog })));

export default function App() {
  const queryClient = useQueryClient();
  const { view, selectedModelId, theme, language, density, modelSort, setTheme, setLanguage, setDensity, setModelSort } = useAppStore(useShallow((state) => ({ view: state.view, selectedModelId: state.selectedModelId, theme: state.theme, language: state.language, density: state.density, modelSort: state.modelSort, setTheme: state.setTheme, setLanguage: state.setLanguage, setDensity: state.setDensity, setModelSort: state.setModelSort })));
  const [newCollection, setNewCollection] = useState(false);
  const [projectImportOpen, setProjectImportOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const { backend, backendLoading, backendError, retryBackend, remoteOffline } = useServerSync();
  const { data: roots = [], isLoading, error: rootsError, refetch: retryRoots } = useQuery({ queryKey: ["roots", backend?.mode, backend?.serverId], queryFn: api.roots, enabled: Boolean(backend && (backend.mode === "local" || backend.online)) });
  const { data: preferences } = useQuery({ queryKey: ["preferences"], queryFn: api.preferences });
  const [preferencesHydrated, setPreferencesHydrated] = useState(false);
  const [preferenceError, setPreferenceError] = useState("");

  useEffect(() => {
    if (!preferences || preferencesHydrated) return;
    if (["system", "light", "dark"].includes(preferences.ui_theme)) setTheme(preferences.ui_theme as typeof theme);
    if (["system", "en", "ca", "es"].includes(preferences.ui_language)) setLanguage(preferences.ui_language as typeof language);
    if (["compact", "comfortable", "large"].includes(preferences.ui_density)) setDensity(preferences.ui_density as typeof density);
    if (["name", "added", "modified", "opened"].includes(preferences.ui_model_sort)) setModelSort(preferences.ui_model_sort as typeof modelSort);
    setPreferencesHydrated(true);
  }, [density, language, modelSort, preferences, preferencesHydrated, setDensity, setLanguage, setModelSort, setTheme, theme]);

  useEffect(() => {
    if (!preferencesHydrated) return;
    const next = { ui_theme: theme, ui_language: language, ui_density: density, ui_model_sort: modelSort };
    const changed = Object.entries(next).filter(([key, value]) => preferences?.[key] !== value);
    setPreferenceError("");
    if (!changed.length) return;
    void Promise.all(changed.map(([key, value]) => api.savePreference(key, value))).then(() => {
      queryClient.setQueryData<Record<string, string>>(["preferences"], (current = {}) => ({ ...current, ...next }));
    }).catch(reason => setPreferenceError(reason instanceof Error ? reason.message : String(reason)));
  }, [density, language, modelSort, preferences, preferencesHydrated, queryClient, theme]);

  useEffect(() => {
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    };
    apply();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "k") {
        event.preventDefault();
        document.querySelector<HTMLInputElement>(".search-field input")?.focus();
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "n") {
        event.preventDefault();
        if (!selectedModelId) setNewProjectOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedModelId]);

  useEffect(() => {
    const unlisteners: Array<() => void> = [];
    let disposed = false;
    let modelsTimer: number | undefined;
    const invalidateModels = () => {
      if (modelsTimer != null) return;
      modelsTimer = window.setTimeout(() => {
        modelsTimer = undefined;
        ["models", "folders", "library-assets", "collections", "duplicate-groups", "duplicate-stats", "nurb-sources"]
          .forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
        if (selectedModelId) {
          void queryClient.invalidateQueries({ queryKey: ["model", selectedModelId], exact: true });
          void queryClient.invalidateQueries({ queryKey: ["related-models", selectedModelId], exact: true });
        }
      }, 200);
    };
    Promise.all([
      onBackendEvent("models-changed", invalidateModels),
      onBackendEvent("root-status-changed", () => queryClient.invalidateQueries({ queryKey: ["roots"] })),
      onBackendEvent("backups-changed", () => { queryClient.invalidateQueries({ queryKey: ["backup-destinations"] }); queryClient.invalidateQueries({ queryKey: ["backup-runs"] }); queryClient.invalidateQueries({ queryKey: ["backup-archives"] }); })
    ]).then((values) => disposed ? values.forEach((unlisten) => unlisten()) : unlisteners.push(...values));
    return () => {
      disposed = true;
      if (modelsTimer != null) window.clearTimeout(modelsTimer);
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [queryClient, selectedModelId]);

  if (backendLoading || (backend?.mode === "local" && isLoading) || (backend?.mode === "remote" && backend.online && isLoading)) return <div className="app-boot"><div className="app-boot__mark">V</div></div>;
  if (backend?.mode === "remote" && (!backend.online || remoteOffline)) return <RemoteOfflineScreen
    status={{ ...backend, online: false, lastError: remoteOffline ? t("The server stopped responding.") : backend.lastError }}
    onChange={(next) => {
      if (next.mode !== backend.mode || next.serverId !== backend.serverId) {
        useAppStore.getState().selectView("library");
        useAppStore.getState().clearFilters();
      }
      queryClient.setQueryData(["backend-connection"], next);
      void queryClient.invalidateQueries();
    }}
  />;
  if (!backend || rootsError) return <div className="app-boot"><div role="alert">
    <p>{String(backendError ?? rootsError)}</p>
    <button className="button button--quiet" onClick={() => void (backend ? retryRoots() : retryBackend())}>{t("Retry")}</button>
  </div></div>;
  if (backend.mode === "local" && !roots.length) return <Onboarding savedServer={backend} onComplete={() => queryClient.invalidateQueries({ queryKey: ["roots"] })} onConnected={(next) => { queryClient.setQueryData(["backend-connection"], next); void queryClient.invalidateQueries(); }} />;

  const shell = (
    <div className="app-shell" data-language={language}>
      {!selectedModelId && <Sidebar onNewCollection={() => setNewCollection(true)} />}
      <main className={`app-main ${selectedModelId ? "app-main--detail" : ""}`}>
        {!selectedModelId && view !== "settings" && <Topbar onNewProject={() => setNewProjectOpen(true)} onProjectImport={() => setProjectImportOpen(true)} />}
        <Suspense fallback={<div className="detail-loading"><span>{t("Preparing project…")}</span></div>}>{selectedModelId ? <ModelDetailView modelId={selectedModelId} /> : view === "settings" ? <SettingsView connection={backend} roots={roots} preferenceError={preferenceError} /> : <LibraryView roots={roots} onNewCollection={() => setNewCollection(true)} onNewProject={() => setNewProjectOpen(true)} />}</Suspense>
      </main>
      {!selectedModelId && backend?.mode !== "remote" && <IndexStatus roots={roots} />}
      <Suspense fallback={null}>
        {newCollection && <NewCollectionDialog onClose={() => setNewCollection(false)} />}
        {projectImportOpen && <ImportProjectPackageDialog onClose={() => setProjectImportOpen(false)} />}
        {newProjectOpen && <NewProjectDialog projectIds={useAppStore.getState().selectedModelIds} onClose={() => setNewProjectOpen(false)} />}
      </Suspense>
    </div>
  );
  return backend.mode === "local" ? <NurbProvider roots={roots}>{shell}</NurbProvider> : shell;
}
