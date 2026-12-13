import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { cancel, Format, requestPermissions, scan } from "@tauri-apps/plugin-barcode-scanner";
import {
  ChevronRight, CircleAlert, Clock3, CloudCheck, CloudDownload, Heart,
  LibraryBig, LoaderCircle, QrCode, Search, SlidersHorizontal, X, Boxes,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ErrorState } from "../../components/ErrorState";
import { PullToRefresh } from "../../components/PullToRefresh";
import { QrScannerOverlay } from "../../components/QrScannerOverlay";
import { isDemoCredential } from "../../lib/demo";
import { fileFormat, filterLocalProjects } from "../../lib/localProjects";
import { useDebouncedSearch } from "../../lib/useDebouncedSearch";
import { notifyCompletion } from "../../lib/notifications";
import {
  listOfflineLibrary, listOfflineManifests, syncOfflineScope, type OfflineScopeInput,
} from "../../lib/offline";
import { parseProjectQrPayload } from "../../lib/projectQr";
import { CompanionError, requestJson } from "../../lib/transport";
import { localizedError, t } from "../../lib/i18n";
import type {
  Collection, CompanionPage, Credential, FolderSummary, NurbLibrary, ProjectDetail, ProjectSummary, SavedSearch, ServerStatus, Tag,
} from "../../types";
import { NURB_TAG, libraryItems, nurbItems } from "@volum/shared/nurb";
import { acceptsNurb, activeFilters, changeScope, LibraryFilters, projectParams, type Filters } from "./LibraryFilters";
import { NurbCard } from "./NurbCard";
import { ProjectImage } from "../project/ProjectMedia";

export type Tab = "library" | "favorites" | "upload" | "collections" | "settings";

function ProjectCard({ credential, project, format, offline, cover, onOpen }: { format?: string; credential: Credential; project: ProjectSummary; offline?: boolean; cover?: Blob; onOpen: () => void }) {
  return <button id={`project-${project.id}`} className="project-card" onClick={onOpen}>
    <ProjectImage credential={credential} offlineBlob={cover} projectId={project.id} revision={`${project.modifiedAt}:${project.coverPhotoId ?? "asset"}`} />
    <div className="project-card__copy"><strong>{project.displayName}</strong><span><span>{project.folderName}</span>{project.folderName && " · "}{project.assetCount} {t(project.assetCount === 1 ? "file" : "files")}</span></div>
    <span className="project-card__format">{fileFormat(format || project.primaryExtension) || "3D"}</span>
    {project.missing && <span className="project-card__missing">{t("Missing")}</span>}
    {project.favorite && <Heart className="project-card__favorite" size={15} fill="currentColor" />}
    {offline && <CloudCheck className="project-card__offline" size={15} />}
  </button>;
}

export interface LibraryView {
  filters: Filters;
  openedId?: string;
  scrollY: number;
  stripOffset: number;
}

export function LibraryScreen({ credential, tab, verified, nurbEnabled, initialView, onOpen }: {
  credential: Credential;
  tab: Tab;
  verified: boolean;
  nurbEnabled: boolean;
  initialView?: LibraryView;
  onOpen: (id: string, view: LibraryView) => void;
}) {
  const queryClient = useQueryClient();
  const searchField = useDebouncedSearch(initialView?.filters.search);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selection, setSelection] = useState<Filters>(initialView?.filters ?? {});
  const strip = useRef<HTMLElement>(null);
  const restore = useRef(initialView);
  const openProject = (id: string) => onOpen(id, {
    openedId: id, filters: { ...selection, search: searchField.value },
    scrollY: window.scrollY, stripOffset: strip.current?.scrollLeft ?? 0,
  });
  const [packBusy, setPackBusy] = useState(false);
  const [packProgress, setPackProgress] = useState({ completed: 0, total: 0 });
  const [packError, setPackError] = useState("");
  const [projectScannerOpen, setProjectScannerOpen] = useState(false);
  const [projectScanBusy, setProjectScanBusy] = useState(false);
  const [projectScanError, setProjectScanError] = useState("");
  const projectScanCanceled = useRef(false);
  const collections = useQuery({ queryKey: ["collections"], queryFn: () => requestJson<Collection[]>(credential, "/api/v1/collections"), enabled: verified });
  const folders = useQuery({ queryKey: ["folders"], queryFn: () => requestJson<FolderSummary[]>(credential, "/api/v1/folders"), enabled: verified });
  const savedSearches = useQuery({ queryKey: ["saved-searches"], queryFn: () => requestJson<SavedSearch[]>(credential, "/api/v1/saved-searches"), enabled: verified });
  const tags = useQuery({ queryKey: ["tags"], queryFn: () => requestJson<Tag[]>(credential, "/api/v1/tags"), enabled: verified });
  const offline = useQuery({ queryKey: ["offline-manifests", credential.serverId], queryFn: () => listOfflineManifests(credential.serverId), staleTime: Infinity });
  const favorites = tab === "favorites";
  const canBrowseNurb = verified && nurbEnabled && !favorites;
  const nurb = useQuery({
    queryKey: ["nurb-projects", credential.serverId],
    queryFn: () => requestJson<NurbLibrary>(credential, "/api/v1/nurb/projects"),
    enabled: canBrowseNurb, gcTime: 0, staleTime: 0, retry: false,
  });
  const { folderId, savedSearchId, collectionId, recent, format } = selection;
  const query = useMemo(() => ({
    ...selection,
    search: searchField.query,
    favorite: favorites || selection.favorite,
    tagId: selection.tagId === NURB_TAG && !canBrowseNurb ? undefined : selection.tagId,
  }), [selection, favorites, searchField.query, canBrowseNurb]);
  const filters = projectParams(query).toString();
  const nurbOnly = query.tagId === NURB_TAG;
  const projects = useInfiniteQuery({
    queryKey: ["projects", tab, filters, nurbOnly],
    initialPageParam: "",
    enabled: verified && !nurbOnly,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams(filters);
      if (pageParam) params.set("cursor", pageParam);
      return requestJson<CompanionPage<ProjectSummary>>(credential, `/api/v1/projects?${params}`);
    },
    getNextPageParam: (last) => last.nextCursor,
  });
  const needOfflineLibrary = !verified || projects.isError;
  const offlineProjects = useQuery({
    queryKey: ["offline-library", credential.serverId],
    queryFn: () => listOfflineLibrary(credential.serverId),
    enabled: needOfflineLibrary,
    staleTime: Infinity,
  });
  const items = useMemo(() => projects.data?.pages.flatMap((page) => page.items) ?? [], [projects.data]);
  const savedProjects = needOfflineLibrary ? offlineProjects.data : undefined;
  const cachedItems = useMemo(() => filterLocalProjects(
    (savedProjects ?? []).map((snapshot) => snapshot.detail), new URLSearchParams(filters), folders.data,
  ), [filters, savedProjects, folders.data]);
  const usingOfflineFallback = !verified || Boolean(savedProjects?.length);
  const savedCovers = useMemo(() => new Map(savedProjects?.map(({ manifest, cover }) => [manifest.projectId, cover])), [savedProjects]);
  const showNurb = canBrowseNurb && !usingOfflineFallback && acceptsNurb(query) && (!query.tagId || nurbOnly);
  const sources = showNurb && !nurb.isError ? nurb.data : undefined;
  const combined = useMemo(() => {
    const cards = nurbItems(sources?.projects ?? [], sources?.folders ?? [], folder => folder.id);
    const byModel = new Map(sources?.folders.flatMap(folder => folder.models.map(model => [model.id, folder] as const)));
    return libraryItems(items, projects.data?.pages[0]?.total ?? 0, "library", query, cards, byModel);
  }, [items, projects.data, sources, query]);
  const visibleItems = usingOfflineFallback ? cachedItems : combined.models;
  const loading = usingOfflineFallback ? offlineProjects.isPending :
    (!nurbOnly && projects.isPending) || (showNurb && nurb.isPending);
  const total = usingOfflineFallback ? cachedItems.length : combined.total;
  useLayoutEffect(() => {
    if (!restore.current || loading) return;
    const { scrollY, stripOffset } = restore.current;
    restore.current = undefined;
    if (strip.current) strip.current.scrollLeft = stripOffset;
    if (scrollY !== window.scrollY) window.scrollTo(0, scrollY);
  }, [loading]);
  const activeFolder = folders.data?.find((item) => item.id === folderId);
  const activeSaved = savedSearches.data?.find((item) => item.id === savedSearchId);
  const title = favorites ? t("Favorites") : t("Library");
  const explainNurb = verified && !isDemoCredential(credential) && !nurbEnabled && !favorites &&
    searchField.query.toLowerCase() === "nurb";
  // For filtered, multi-page results some exports may still be on later
  // pages. Wait until the count is exact before showing a grouped total.
  const partialGroups = projects.hasNextPage && sources?.folders.some(folder => folder.models.length) &&
    (query.search || query.format || query.dateFrom || query.dateTo || query.availability);
  const showTotal = !loading && (usingOfflineFallback || (!projects.isError && !partialGroups && total >= 0));
  const options = {
    favorites, collections: collections.data ?? [], folders: folders.data ?? [], savedSearches: savedSearches.data ?? [],
    tags: usingOfflineFallback
      ? [...new Map(savedProjects?.flatMap(item => item.detail.tags.map(tag => [tag.id, tag] as const))).values()]
      : tags.data ?? [],
  };
  const applied = { ...selection, search: searchField.value, tagId: query.tagId };
  const chips = activeFilters(applied, options);
  const filterCount = chips.length;
  const offlineIds = useMemo(() => new Set(offline.data?.map((manifest) => manifest.projectId)), [offline.data]);
  const apply = (next: Filters) => {
    setFiltersOpen(false);
    setSelection(next);
    searchField.replace(next.search ?? "");
    setPackError("");
  };
  const refresh = () => Promise.all([
    ...(verified ? [queryClient.invalidateQueries({ queryKey: ["status", credential.baseUrl] }),
      collections.refetch(), folders.refetch(), savedSearches.refetch(), tags.refetch()] : []),
    ...(verified && !nurbOnly ? [projects.refetch()] : []),
    ...(canBrowseNurb ? [nurb.refetch()] : []),
    offline.refetch(), ...(needOfflineLibrary ? [offlineProjects.refetch()] : []),
  ]);
  const saveScopeOffline = async () => {
    setPackBusy(true); setPackProgress({ completed: 0, total: 0 }); setPackError("");
    try {
      const params = new URLSearchParams(filters);
      params.delete("limit");
      const kind: OfflineScopeInput["kind"] = savedSearchId ? "saved-search" : collectionId ? "collection" : "folder";
      const scopeId = savedSearchId || collectionId || folderId;
      if (!scopeId) return;
      const label = savedSearchId ? activeSaved?.name ?? t("Saved search") : collectionId
        ? collections.data?.find(item => item.id === collectionId)?.name ?? t("Collection")
        : activeFolder?.name ?? t("Folder");
      const scope = await syncOfflineScope(
        credential,
        { serverId: credential.serverId, kind, scopeId, label, params: params.toString() },
        queryClient.getQueryData<ServerStatus>(["status", credential.baseUrl])?.libraryRevision,
        (progress) => setPackProgress({ completed: progress.completed, total: progress.total }),
      );
      setPackError(scope.error ?? "");
      await offline.refetch();
      if (needOfflineLibrary) await offlineProjects.refetch();
      await notifyCompletion(
        t(scope.error ? "Offline download finished with errors" : "Offline download complete"),
        scope.error ?? t("{count} projects are ready offline.", { count: scope.projectIds.length }),
      );
    } catch (reason) {
      setPackError(localizedError(reason));
    } finally { setPackBusy(false); }
  };
  const scanProject = async () => {
    projectScanCanceled.current = false;
    setProjectScanBusy(true); setProjectScanError("");
    try {
      const permission = await requestPermissions();
      if (permission !== "granted") throw new Error(t("Camera access is needed to scan a project code."));
      if (projectScanCanceled.current) return;
      const result = await scan({ formats: [Format.QRCode], cameraDirection: "back", windowed: true });
      if (projectScanCanceled.current) return;
      const payload = parseProjectQrPayload(result.content);
      if (payload.serverId !== credential.serverId) throw new Error(t("This project belongs to a different Volum Desktop."));
      const project = await requestJson<ProjectDetail>(credential, `/api/v1/projects/${encodeURIComponent(payload.projectId)}`);
      if (projectScanCanceled.current) return;
      queryClient.setQueryData(["project", payload.projectId], project);
      setProjectScannerOpen(false);
      openProject(payload.projectId);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      if (!projectScanCanceled.current && !/cancel/i.test(message)) {
        setProjectScanError(reason instanceof CompanionError && reason.code === "not_found" ? t("This project is no longer available.") : localizedError(reason));
      }
    }
    finally { setProjectScanBusy(false); }
  };
  const closeProjectScanner = async () => {
    projectScanCanceled.current = true;
    setProjectScannerOpen(false);
    if (projectScanBusy) await cancel().catch(() => undefined);
    setProjectScanBusy(false);
  };
  return <main className="library-screen">
    <PullToRefresh onRefresh={refresh} />
    <header className="mobile-header">
      <div>
        <h1>{title}</h1>
        <p>{showTotal ? `${total} ${t(total === 1 ? "project" : "projects")}` : t("Your private collection")}</p>
      </div>
      {verified && !isDemoCredential(credential) && <div className="mobile-header__actions">
        <button className="round-button" aria-label={t("Open project scanner")} onClick={() => {
          setProjectScanError("");
          setProjectScannerOpen(true);
        }}><QrCode /></button>
      </div>}
    </header>
    {usingOfflineFallback && <div className="offline-fallback-banner" role="status"><CloudCheck /><span><strong>{t("Showing saved projects")}</strong><small>{t("Search and filters apply to projects saved on this device.")}</small></span></div>}
    <div className="library-search-row">
      <form className="search-field" role="search" onSubmit={(event) => {
        event.preventDefault();
        searchField.submit();
        event.currentTarget.querySelector("input")?.blur();
      }}>
        <Search size={18} />
        <input aria-label={t("Search projects")} enterKeyHint="search" value={searchField.value}
          onChange={(event) => searchField.change(event.target.value)} placeholder={t("Search projects")} />
        {searchField.value
          ? <button type="button" aria-label={t("Clear search")} onClick={() => searchField.change("")}><X size={18} /></button>
          : <button type="submit" aria-label={t("Search")}><ChevronRight size={18} /></button>}
      </form>
      <button id="library-filter" className={`filter-button ${filterCount ? "is-active" : ""}`} aria-label={t("Filter and sort")} onClick={() => setFiltersOpen(true)}>
        <SlidersHorizontal />{filterCount > 0 && <span>{filterCount}</span>}
      </button>
    </div>
    {!usingOfflineFallback && !favorites && !searchField.query && !savedSearchId && !folderId && <section className="collection-strip" ref={strip}>
      <button className={`is-single-line ${!filterCount ? "is-active" : ""}`} aria-pressed={!filterCount} onClick={() => apply({})}>
        <LibraryBig /><span>{t("All projects")}</span>
      </button>
      <button className={`is-single-line ${recent ? "is-active" : ""}`} aria-pressed={Boolean(recent)}
        onClick={() => apply(changeScope(applied, { recent: true, sort: "opened" }))}>
        <Clock3 /><span>{t("Recent")}</span>
      </button>
      {options.collections.map(collection => <button className={collectionId === collection.id ? "is-active" : ""}
        aria-pressed={collectionId === collection.id} key={collection.id}
        onClick={() => apply(changeScope(applied, { collectionId: collection.id }))}
        style={{ "--collection-color": collection.color } as React.CSSProperties}>
        <Boxes /><span>{collection.name}</span><small>{collection.modelCount}</small>
      </button>)}
    </section>}
    {chips.length > 0 && <div className="active-filters">
      <div>{chips.map(({ label, clear }, index) => <button key={index} aria-label={t("Remove filter {name}", { name: label })} onClick={() => apply(clear)}>
        <span>{label}</span><X size={14} />
      </button>)}</div>
      {chips.length > 1 && <button className="text-button" onClick={() => apply(selection.savedSearchId ? {} : { search: searchField.value })}>{t("Clear")}</button>}
    </div>}
    {showNurb && (nurb.isError || sources?.databaseUnavailable) && <div className="nurb-warning" role="status">
      <span>{t("Couldn’t load all Nurb projects.")}</span>
      <button className="text-button" disabled={nurb.isFetching} onClick={() => void refresh()}>{t("Try again")}</button>
    </div>}
    {!usingOfflineFallback && !nurbOnly && !isDemoCredential(credential) && (collectionId || folderId || savedSearchId) &&
      <section className="scope-offline">
        <div><CloudDownload /><span>
          <strong>{t("Keep this view offline")}</strong>
          <small>{packBusy
            ? t("{completed} of {total} projects", { completed: packProgress.completed, total: packProgress.total || "…" })
            : t("Download matching Volum projects.")}</small>
        </span></div>
        <button disabled={packBusy || projects.isError || searchField.pending || loading || !projects.data?.pages[0]?.total}
          onClick={() => void saveScopeOffline()}>
          {packBusy ? <LoaderCircle className="spin" /> : t("Download")}
        </button>
        {packBusy && packProgress.total > 0 && <div className="upload-progress">
          <span style={{ width: `${packProgress.completed / packProgress.total * 100}%` }} />
        </div>}
        {packError && <div className="scope-offline__error" role="alert"><CircleAlert />{packError}</div>}
      </section>}
    {loading ? <div className="project-grid skeleton-grid">
      {Array.from({ length: 8 }, (_, index) => <div className="skeleton-card" key={index}><i /><span /><small /></div>)}
    </div> : projects.isError && !usingOfflineFallback ?
      <ErrorState error={projects.error} retrying={projects.isFetching} onRetry={() => void projects.refetch()} /> :
      visibleItems.length ? <>
        <div className="project-grid">{visibleItems.map(project => "nurb" in project
          ? <NurbCard key={project.id} credential={credential} project={project.nurb} onOpen={openProject} />
          : <ProjectCard key={project.id} credential={credential} project={project} format={format} offline={offlineIds.has(project.id)}
              cover={usingOfflineFallback ? savedCovers.get(project.id) : undefined} onOpen={() => openProject(project.id)} />
        )}</div>
        {!usingOfflineFallback && projects.hasNextPage && <button className="load-more" disabled={projects.isFetchingNextPage} onClick={() => void projects.fetchNextPage()}>
          {projects.isFetchingNextPage ? <LoaderCircle className="spin" /> : t("Load more projects")}
        </button>}
      </> : <div className="center-state"><Search size={27} /><strong>{t("No projects found")}</strong><p>{explainNurb
          ? t("To browse Nurb, update Volum Desktop and enable Settings → Mobile access → Share Nurb projects.")
          : t("Try another search, folder, or filter.")}</p>
        {(filterCount > 0 || searchField.value) && <button className="text-button" onClick={() => apply({})}>{t("Clear all")}</button>}
      </div>}
    {filtersOpen && <LibraryFilters value={applied} options={options} nurb={canBrowseNurb && !usingOfflineFallback}
      offline={usingOfflineFallback} onClose={() => setFiltersOpen(false)} onApply={apply} />}
    {verified && projectScannerOpen && !projectScanBusy && <div className="sheet-scrim" role="presentation" onClick={() => void closeProjectScanner()}><section className="mobile-sheet project-scanner-sheet" role="dialog" aria-modal="true" aria-labelledby="project-scanner-title" onClick={(event) => event.stopPropagation()}><header><div><div className="eyebrow">{t("PROJECT QR")}</div><h2 id="project-scanner-title">{t("Open a shared project")}</h2></div><button className="round-button" data-mobile-back aria-label={t("Close")} onClick={() => void closeProjectScanner()}><X /></button></header><div className="project-scanner-sheet__icon"><QrCode /></div><p>{t("Scan a project QR shown by Volum Desktop or another device paired with this same Desktop.")}</p><small>{t("This does not pair the app with Volum Desktop. Pairing codes are scanned from the connection screen.")}</small>{projectScanError && <div className="error-banner" role="alert"><CircleAlert />{projectScanError}</div>}<button className="button button--primary button--large" onClick={() => void scanProject()}><QrCode />{t("Scan project QR")}</button></section></div>}
    {projectScannerOpen && projectScanBusy && <QrScannerOverlay title={t("Scan a project QR")} instructions={t("Point the camera at a project code shown in Volum Desktop or another paired Volum device.")} onCancel={() => void closeProjectScanner()} />}
  </main>;
}
