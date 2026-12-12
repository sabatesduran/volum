import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { cancel, Format, requestPermissions, scan } from "@tauri-apps/plugin-barcode-scanner";
import {
  Check, ChevronRight, CircleAlert, Clock3, CloudCheck, CloudDownload, Folder, Heart,
  LibraryBig, LoaderCircle, QrCode, Search, SlidersHorizontal, X, Boxes,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ErrorState } from "../../components/ErrorState";
import { PullToRefresh } from "../../components/PullToRefresh";
import { QrScannerOverlay } from "../../components/QrScannerOverlay";
import { isDemoCredential } from "../../lib/demo";
import { filterLocalProjects } from "../../lib/localProjects";
import { useDebouncedSearch } from "../../lib/useDebouncedSearch";
import { notifyCompletion } from "../../lib/notifications";
import {
  listOfflineLibrary, listOfflineManifests, syncOfflineScope, type OfflineScopeInput,
} from "../../lib/offline";
import { parseProjectQrPayload } from "../../lib/projectQr";
import { CompanionError, requestJson } from "../../lib/transport";
import { localizedError, t } from "../../lib/i18n";
import type {
  Collection, CompanionPage, Credential, FolderSummary, ProjectDetail, ProjectSummary, SavedSearch, ServerStatus, Tag,
} from "../../types";
import { ProjectImage } from "../project/ProjectMedia";

export type Tab = "library" | "favorites" | "upload" | "collections" | "settings";

function ProjectCard({ credential, project, offline, cover, onOpen }: { credential: Credential; project: ProjectSummary; offline?: boolean; cover?: Blob; onOpen: () => void }) {
  return <button id={`project-${project.id}`} className="project-card" onClick={onOpen}>
    <ProjectImage credential={credential} offlineBlob={cover} projectId={project.id} revision={`${project.modifiedAt}:${project.coverPhotoId ?? "asset"}`} />
    <div className="project-card__copy"><strong>{project.displayName}</strong><span><span>{project.folderName}</span>{project.folderName && " · "}{project.assetCount} {t(project.assetCount === 1 ? "file" : "files")}</span></div>
    <span className="project-card__format">{project.primaryExtension || "3D"}</span>
    {project.favorite && <Heart className="project-card__favorite" size={15} fill="currentColor" />}
    {offline && <CloudCheck className="project-card__offline" size={15} />}
  </button>;
}

export interface LibraryView {
  search: string;
  folderId: string;
  savedSearchId: string;
  recentOnly: boolean;
  format: string;
  availability: string;
  tagId: string;
  sort: "modified" | "added" | "opened" | "name";
  scrollY: number;
  stripOffset: number;
}

export function LibraryScreen({ credential, tab, selectedCollection, verified, initialView, onCollection, onOpen }: {
  credential: Credential;
  tab: Tab;
  selectedCollection?: string;
  verified: boolean;
  initialView?: LibraryView;
  onCollection: (id?: string) => void;
  onOpen: (id: string, view: LibraryView) => void;
}) {
  const queryClient = useQueryClient();
  const searchField = useDebouncedSearch(initialView?.search);
  const search = searchField.query;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [folderId, setFolderId] = useState(initialView?.folderId ?? "");
  const [savedSearchId, setSavedSearchId] = useState(initialView?.savedSearchId ?? "");
  const [recentOnly, setRecentOnly] = useState(initialView?.recentOnly ?? false);
  const [format, setFormat] = useState(initialView?.format ?? "");
  const [availability, setAvailability] = useState(initialView?.availability ?? "");
  const [tagId, setTagId] = useState(initialView?.tagId ?? "");
  const [sort, setSort] = useState<LibraryView["sort"]>(initialView?.sort ?? "modified");
  const strip = useRef<HTMLElement>(null);
  const restore = useRef(initialView);
  const openProject = (id: string) => onOpen(id, {
    search: searchField.value, folderId, savedSearchId, recentOnly, format, availability, tagId, sort,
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
  const savedQuery = savedSearches.data?.find((item) => item.id === savedSearchId)?.query;
  const buildParams = () => {
    const params = new URLSearchParams({ limit: "48", sort });
    const effectiveSearch = search || savedQuery?.search;
    if (tab === "favorites" || savedQuery?.favorite) params.set("favorite", "true");
    if (tab === "library" && (recentOnly || savedQuery?.recent)) params.set("recent", "true");
    if (selectedCollection || savedQuery?.collectionId) params.set("collectionId", selectedCollection || savedQuery!.collectionId!);
    if (folderId || savedQuery?.folderId) params.set("folderId", folderId || savedQuery!.folderId!);
    if (effectiveSearch) params.set("search", effectiveSearch);
    if (format || savedQuery?.format) params.set("format", format || savedQuery!.format!);
    if (availability || savedQuery?.availability) params.set("availability", availability || savedQuery!.availability!);
    if (tagId || savedQuery?.tagId) params.set("tagId", tagId || savedQuery!.tagId!);
    if (savedQuery?.dateField) params.set("dateField", savedQuery.dateField);
    if (savedQuery?.dateFrom) params.set("dateFrom", savedQuery.dateFrom);
    if (savedQuery?.dateTo) params.set("dateTo", savedQuery.dateTo);
    return params;
  };
  const filters = buildParams().toString();
  const projects = useInfiniteQuery({
    queryKey: ["projects", tab, filters],
    initialPageParam: "",
    enabled: verified && (!savedSearchId || !savedSearches.isPending),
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
    (savedProjects ?? []).map((snapshot) => snapshot.detail), new URLSearchParams(filters),
  ), [filters, savedProjects]);
  const usingOfflineFallback = !verified || Boolean(savedProjects?.length);
  const savedCovers = useMemo(() => new Map(savedProjects?.map(({ manifest, cover }) => [manifest.projectId, cover])), [savedProjects]);
  const visibleItems = usingOfflineFallback ? cachedItems : items;
  const total = usingOfflineFallback ? cachedItems.length : projects.data?.pages[0]?.total;
  const loading = usingOfflineFallback ? offlineProjects.isPending : projects.isPending;
  useLayoutEffect(() => {
    if (!restore.current || loading) return;
    const { scrollY, stripOffset } = restore.current;
    restore.current = undefined;
    if (strip.current) strip.current.scrollLeft = stripOffset;
    if (scrollY !== window.scrollY) window.scrollTo(0, scrollY);
  }, [loading]);
  const activeFolder = folders.data?.find((item) => item.id === folderId);
  const activeSaved = savedSearches.data?.find((item) => item.id === savedSearchId);
  const title = tab === "favorites" ? t("Favorites") : recentOnly ? t("Recent") : activeSaved?.name ?? activeFolder?.name ?? (selectedCollection ? collections.data?.find((item) => item.id === selectedCollection)?.name ?? t("Collection") : t("Library"));
  const filterCount = [folderId, savedSearchId, recentOnly ? "recent" : "", format, availability, tagId, sort !== "modified" ? sort : ""].filter(Boolean).length;
  const offlineIds = useMemo(() => new Set(offline.data?.map((manifest) => manifest.projectId)), [offline.data]);
  const clearScope = () => { setFolderId(""); setSavedSearchId(""); setRecentOnly(false); onCollection(undefined); };
  const resetFilters = () => {
    clearScope();
    setFormat("");
    setAvailability("");
    setTagId("");
    setSort("modified");
  };
  const saveScopeOffline = async () => {
    setPackBusy(true); setPackProgress({ completed: 0, total: 0 }); setPackError("");
    try {
      const params = new URLSearchParams(filters);
      params.delete("limit");
      const kind: OfflineScopeInput["kind"] = selectedCollection ? "collection" : folderId ? "folder" : "saved-search";
      const scopeId = selectedCollection || folderId || savedSearchId;
      const label = selectedCollection
        ? collections.data?.find((item) => item.id === selectedCollection)?.name ?? t("Collection")
        : folderId
          ? folders.data?.find((item) => item.id === folderId)?.name ?? t("Folder")
          : savedSearches.data?.find((item) => item.id === savedSearchId)?.name ?? t("Saved search");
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
    <PullToRefresh onRefresh={() => Promise.all([...(verified ? [projects.refetch(), collections.refetch(), folders.refetch(), savedSearches.refetch(), tags.refetch()] : []), offline.refetch(), ...(needOfflineLibrary ? [offlineProjects.refetch()] : [])])} />
    <header className="mobile-header"><div><h1>{title}</h1><p>{typeof total === "number" && total >= 0 ? `${total} ${t(total === 1 ? "project" : "projects")}` : t("Your private collection")}</p></div>{verified && !isDemoCredential(credential) && <div className="mobile-header__actions"><button className="round-button" aria-label={t("Open project scanner")} onClick={() => { setProjectScanError(""); setProjectScannerOpen(true); }}><QrCode /></button></div>}</header>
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
      {!verified && (filterCount > 0 || selectedCollection) && <button className="text-button" onClick={resetFilters}>{t("Clear")}</button>}
      {verified && <button id="library-filter" className={`filter-button ${filterCount ? "is-active" : ""}`} aria-label={t("Filter and sort")} onClick={() => setFiltersOpen(true)}><SlidersHorizontal />{filterCount > 0 && <span>{filterCount}</span>}</button>}
    </div>
    {verified && tab === "library" && !search && <section className="collection-strip" ref={strip}><button className={`is-single-line ${!selectedCollection && !folderId && !savedSearchId && !recentOnly ? "is-active" : ""}`} onClick={clearScope}><LibraryBig /><span>{t("All projects")}</span></button><button className={`is-single-line ${recentOnly ? "is-active" : ""}`} onClick={() => { setFolderId(""); setSavedSearchId(""); setRecentOnly(true); onCollection(undefined); }}><Clock3 /><span>{t("Recent")}</span></button>{collections.data?.map((collection) => <button className={selectedCollection === collection.id ? "is-active" : ""} key={collection.id} onClick={() => { setFolderId(""); setSavedSearchId(""); setRecentOnly(false); onCollection(collection.id); }} style={{ "--collection-color": collection.color } as React.CSSProperties}><Boxes /><span>{collection.name}</span><small>{collection.modelCount}</small></button>)}</section>}
    {verified && (selectedCollection || folderId || savedSearchId) && <section className="scope-offline"><div><CloudDownload /><span><strong>{t("Keep this view offline")}</strong><small>{packBusy ? t("{completed} of {total} projects", { completed: packProgress.completed, total: packProgress.total || "…" }) : t("Download every project in this collection or folder.")}</small></span></div><button disabled={packBusy || !verified || searchField.pending || loading} onClick={() => void saveScopeOffline()}>{packBusy ? <LoaderCircle className="spin" /> : t("Download")}</button>{packBusy && packProgress.total > 0 && <div className="upload-progress"><span style={{ width: `${packProgress.completed / packProgress.total * 100}%` }} /></div>}{packError && <div className="scope-offline__error" role="alert"><CircleAlert />{packError}</div>}</section>}
    {loading ? <div className="project-grid skeleton-grid">{Array.from({ length: 8 }, (_, index) => <div className="skeleton-card" key={index}><i /><span /><small /></div>)}</div> : projects.isError && !usingOfflineFallback ? <ErrorState error={projects.error} retrying={projects.isFetching} onRetry={() => void projects.refetch()} /> : visibleItems.length ? <><div className="project-grid">{visibleItems.map((project) => <ProjectCard key={project.id} credential={credential} project={project} offline={offlineIds.has(project.id)} cover={usingOfflineFallback ? savedCovers.get(project.id) : undefined} onOpen={() => openProject(project.id)} />)}</div>{!usingOfflineFallback && projects.hasNextPage && <button className="load-more" disabled={projects.isFetchingNextPage} onClick={() => void projects.fetchNextPage()}>{projects.isFetchingNextPage ? <LoaderCircle className="spin" /> : t("Load more projects")}</button>}</> : <div className="center-state"><Search size={27} /><strong>{t("No projects found")}</strong><p>{t("Try another search, folder, or filter.")}</p></div>}
    {verified && filtersOpen && <div className="sheet-scrim" role="presentation" onClick={() => setFiltersOpen(false)}><section className="mobile-sheet mobile-sheet--tall filter-sheet" role="dialog" aria-modal="true" aria-labelledby="filters-title" onClick={(event) => event.stopPropagation()}><header><div><div className="eyebrow">{t("BROWSE")}</div><h2 id="filters-title">{t("Filter & sort")}</h2></div><button className="round-button" data-mobile-back aria-label={t("Close filters")} onClick={() => setFiltersOpen(false)}><X /></button></header><div className="sheet-field-grid"><label className="sheet-field sheet-field--wide"><span>{t("Folder")}</span><select value={folderId} onChange={(event) => { setFolderId(event.target.value); if (event.target.value) { onCollection(undefined); setSavedSearchId(""); setRecentOnly(false); } }}><option value="">{t("All folders")}</option>{folders.data?.map((folder) => <option key={folder.id} value={folder.id}>{folder.name} · {folder.modelCount}</option>)}</select></label><label className="sheet-field sheet-field--wide"><span>{t("Saved search")}</span><select value={savedSearchId} onChange={(event) => { setSavedSearchId(event.target.value); setSort(savedSearches.data?.find((item) => item.id === event.target.value)?.query.sort ?? "modified"); if (event.target.value) { setFolderId(""); setRecentOnly(false); onCollection(undefined); } }}><option value="">{t("None")}</option>{savedSearches.data?.map((saved) => <option key={saved.id} value={saved.id}>{saved.name}</option>)}</select></label><label className="sheet-field"><span>{t("Format")}</span><select value={format} onChange={(event) => setFormat(event.target.value)}><option value="">{t("All")}</option>{["3mf", "stl", "obj", "step"].map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select></label><label className="sheet-field"><span>{t("Desktop file")}</span><select value={availability} onChange={(event) => setAvailability(event.target.value)}><option value="">{t("Any")}</option><option value="available">{t("Available")}</option><option value="offline">{t("Missing")}</option></select></label><label className="sheet-field sheet-field--wide"><span>{t("Tag")}</span><select value={tagId} onChange={(event) => setTagId(event.target.value)}><option value="">{t("All tags")}</option>{tags.data?.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}</select></label><label className="sheet-field sheet-field--wide"><span>{t("Sort")}</span><select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="modified">{t("Recently modified")}</option><option value="added">{t("Recently added")}</option><option value="opened">{t("Last opened")}</option><option value="name">{t("Name A–Z")}</option></select></label></div><div className="filter-sheet__actions"><button className="button button--quiet" onClick={resetFilters}>{t("Clear")}</button><button className="button button--primary" onClick={() => setFiltersOpen(false)}><Check />{t("Show projects")}</button></div></section></div>}
    {verified && projectScannerOpen && !projectScanBusy && <div className="sheet-scrim" role="presentation" onClick={() => void closeProjectScanner()}><section className="mobile-sheet project-scanner-sheet" role="dialog" aria-modal="true" aria-labelledby="project-scanner-title" onClick={(event) => event.stopPropagation()}><header><div><div className="eyebrow">{t("PROJECT QR")}</div><h2 id="project-scanner-title">{t("Open a shared project")}</h2></div><button className="round-button" data-mobile-back aria-label={t("Close")} onClick={() => void closeProjectScanner()}><X /></button></header><div className="project-scanner-sheet__icon"><QrCode /></div><p>{t("Scan a project QR shown by Volum Desktop or another device paired with this same Desktop.")}</p><small>{t("This does not pair the app with Volum Desktop. Pairing codes are scanned from the connection screen.")}</small>{projectScanError && <div className="error-banner" role="alert"><CircleAlert />{projectScanError}</div>}<button className="button button--primary button--large" onClick={() => void scanProject()}><QrCode />{t("Scan project QR")}</button></section></div>}
    {projectScannerOpen && projectScanBusy && <QrScannerOverlay title={t("Scan a project QR")} instructions={t("Point the camera at a project code shown in Volum Desktop or another paired Volum device.")} onCancel={() => void closeProjectScanner()} />}
  </main>;
}
