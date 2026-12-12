import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, ChevronDown, CloudCheck, CloudDownload, FolderPlus, Grid2X2, HardDrive, LoaderCircle, Pencil, Plus, Rows3, ScanSearch, SlidersHorizontal, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { useAppStore } from "../../app/store";
import { ModelGrid } from "../../components/ModelGrid";
import { DuplicateStacks } from "../../components/DuplicateStacks";
import { usePopover } from "../../components/usePopover";
import { SelectionBar } from "../../components/SelectionBar";
import { api, backendMode, currentBackendConnection, isTauri } from "../../lib/tauri/api";
import type { Density, LibraryRoot, ModelQuery, ModelSort } from "../../types";
import { plural, t } from "../../lib/i18n";
import { useShallow } from "zustand/react/shallow";
import { libraryItems, NURB_TAG } from "../nurb/library";
import { useNurb } from "../nurb/NurbProvider";
import { useRemoteMirror } from "../mirror/useRemoteMirror";

const FilterPanel = lazy(() => import("../../components/FilterPanel").then((module) => ({ default: module.FilterPanel })));

const sortOptions: Array<[ModelSort, string]> = [
  ["modified", "Recently modified"],
  ["added", "Recently added"],
  ["opened", "Last opened"],
  ["name", "Name A–Z"]
];

function sortLabel(sort: ModelSort) {
  return t(sortOptions.find(([value]) => value === sort)?.[1] ?? "Recently modified");
}

function useDebouncedValue<T>(value: T, delay: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [delay, value]);
  return debounced;
}

function FilterControl({ count }: { count: number }) {
  const { open, setOpen, close, rootRef, triggerRef } = usePopover(".date-picker-popover");
  const label = count ? `${t("Filter")} · ${count}` : t("Filter");
  return (
    <div ref={rootRef}>
      <button
        ref={triggerRef}
        className={`filter-button ${count ? "is-active" : ""}`}
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal size={14} />
        <span>{t("Filter")}</span>
        {count > 0 && <strong>{count}</strong>}
      </button>
      {open && <Suspense fallback={null}><FilterPanel onClose={close} /></Suspense>}
    </div>
  );
}

function SortControl({ value, onChange }: { value: ModelSort; onChange: (value: ModelSort) => void }) {
  const { open, setOpen, close, rootRef, triggerRef } = usePopover();
  return <div className={`sort-control ${open ? "is-open" : ""}`} ref={rootRef}><button ref={triggerRef} className="sort-button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}>{sortLabel(value)}<ChevronDown size={14} /></button>{open && <div className="sort-menu" role="menu">{sortOptions.map(([sort, label]) => <button key={sort} role="menuitemradio" aria-checked={value === sort} onClick={() => { onChange(sort); close(); }}><span>{t(label)}</span>{value === sort && <Check size={14} />}</button>)}</div>}</div>;
}

function DensityControl() {
  const { density, setDensity } = useAppStore(useShallow((state) => ({ density: state.density, setDensity: state.setDensity })));
  const choices: Array<[Density, React.ReactNode, string]> = [["compact", <Rows3 size={15} />, "Compact"], ["comfortable", <Grid2X2 size={15} />, "Comfortable"], ["large", <ScanSearch size={16} />, "Large preview"]];
  return <div className="segmented density-control" aria-label={t("Grid density")}>{choices.map(([value, icon, label]) => <button key={value} className={density === value ? "is-active" : ""} onClick={() => setDensity(value)} title={t(label)}>{icon}</button>)}</div>;
}

export function FirstLibraryState({ roots, addingFolder, error, onAddFolder, onNewProject, remote = false }: { roots: LibraryRoot[]; addingFolder: boolean; error: string; onAddFolder: () => void; onNewProject: () => void; remote?: boolean }) {
  const linked = roots.filter((root) => root.rootKind === "linked");
  const scanFailed = linked.some((root) => root.status === "error");
  const scanning = linked.some((root) => root.status === "scanning" || root.status === "paused" || !root.lastScanAt);
  if (!linked.length) return <div className="empty-state empty-state--first-use"><span className="empty-state__icon"><HardDrive size={24} /></span><h2>{t("Your Volum library is ready")}</h2><p>{t(remote ? "Create a managed project on the connected Volum server." : "Create a new project here, or add folders you already use without moving their files.")}</p><div className="empty-state__actions"><button className="button button--primary" onClick={onNewProject}><Plus size={15} />{t("New project")}</button>{!remote && <button className="button button--quiet" disabled={addingFolder} onClick={onAddFolder}>{addingFolder ? <LoaderCircle className="spin" size={15} /> : <FolderPlus size={15} />}{t(addingFolder ? "Adding folder…" : "Add existing folder")}</button>}</div>{error && <div className="form-error" role="alert">{error}</div>}</div>;
  if (scanFailed) return <div className="empty-state empty-state--first-use"><span className="empty-state__icon empty-state__icon--warning"><TriangleAlert size={24} /></span><h2>{t("This folder needs attention")}</h2><p>{t("Volum could not finish scanning it. Check that the folder is available, or choose another one.")}</p><div className="empty-state__actions"><button className="button button--primary" disabled={addingFolder} onClick={onAddFolder}>{addingFolder ? <LoaderCircle className="spin" size={15} /> : <FolderPlus size={15} />}{t(addingFolder ? "Adding folder…" : "Choose another folder")}</button></div>{error && <div className="form-error" role="alert">{error}</div>}</div>;
  if (scanning) return <div className="empty-state empty-state--first-use"><span className="empty-state__icon"><LoaderCircle className="spin" size={24} /></span><h2>{t("Finding your 3D projects…")}</h2><p>{t("Projects will appear here as Volum indexes files and builds previews in the background.")}</p></div>;
  return <div className="empty-state empty-state--first-use"><span className="empty-state__icon"><FolderPlus size={24} /></span><h2>{t("No supported 3D files found")}</h2><p>{t("Choose another folder containing STL, 3MF, OBJ, STEP, or STP files.")}</p><div className="empty-state__actions"><button className="button button--primary" disabled={addingFolder} onClick={onAddFolder}>{addingFolder ? <LoaderCircle className="spin" size={15} /> : <FolderPlus size={15} />}{t(addingFolder ? "Adding folder…" : "Choose another folder")}</button></div>{error && <div className="form-error" role="alert">{error}</div>}</div>;
}

export function LibraryView({ onNewCollection, onNewProject, roots }: { onNewCollection: () => void; onNewProject: () => void; roots: LibraryRoot[] }) {
  const queryClient = useQueryClient();
  const [addingFolder, setAddingFolder] = useState(false);
  const [folderError, setFolderError] = useState("");
  const remote = backendMode() === "remote";
  const mirror = useRemoteMirror();
  const librarySource = remote ? currentBackendConnection()?.serverName ?? t("Remote library") : t("Local 3D project library");
  const { search, view, selectedFolderId, selectedCollectionId, selectedSavedSearchId, selectView, selectFolder, selectCollection, formatFilter, availabilityFilter, tagFilter, dateField, dateFrom, dateTo, modelSort, setModelSort } = useAppStore(useShallow((state) => ({ search: state.search, view: state.view, selectedFolderId: state.selectedFolderId, selectedCollectionId: state.selectedCollectionId, selectedSavedSearchId: state.selectedSavedSearchId, selectView: state.selectView, selectFolder: state.selectFolder, selectCollection: state.selectCollection, formatFilter: state.formatFilter, availabilityFilter: state.availabilityFilter, tagFilter: state.tagFilter, dateField: state.dateField, dateFrom: state.dateFrom, dateTo: state.dateTo, modelSort: state.modelSort, setModelSort: state.setModelSort })));
  const nurb = useNurb();
  const onLibrary = view === "library" || view === "saved";
  const nurbOnly = onLibrary && tagFilter === NURB_TAG;
  const debouncedSearch = useDebouncedValue(search, 90);
  const { data: folders = [] } = useQuery({ queryKey: ["folders"], queryFn: () => api.folders() });
  const { data: collections = [] } = useQuery({ queryKey: ["collections"], queryFn: api.collections });
  const { data: savedSearches = [] } = useQuery({ queryKey: ["saved-searches"], queryFn: api.savedSearches });
  const { data: duplicateStats } = useQuery({ queryKey: ["duplicate-stats"], queryFn: api.duplicateStats, enabled: view === "duplicates" });
  const selectedFolder = folders.find((folder) => folder.id === selectedFolderId);
  const selectedCollection = collections.find((collection) => collection.id === selectedCollectionId);
  const selectedSavedSearch = savedSearches.find((item) => item.id === selectedSavedSearchId);
  const foldersByParent = useMemo(() => {
    const grouped = new Map<string, typeof folders>();
    for (const folder of folders) {
      const parent = folder.parentId ?? "";
      const children = grouped.get(parent);
      if (children) children.push(folder);
      else grouped.set(parent, [folder]);
    }
    return grouped;
  }, [folders]);
  const renderFolders = (parentId = "", depth = 0): React.ReactNode => (foldersByParent.get(parentId) ?? []).map((folder) => {
    const hasChildren = foldersByParent.has(folder.id);
    return <div className="tree-branch" key={folder.id}><button className={`tree-item ${depth > 0 ? "tree-item--child" : ""} ${selectedFolderId === folder.id ? "is-active" : ""}`} style={{ paddingLeft: 9 + depth * 16 }} onClick={() => selectFolder(folder.id)}>{hasChildren ? <ChevronDown size={14} /> : <span />}<span>{folder.name}</span><small>{folder.modelCount}</small></button>{renderFolders(folder.id, depth + 1)}</div>;
  });
  const modelQuery = useMemo<ModelQuery>(() => ({
    search: debouncedSearch || undefined,
    folderId: view === "folders" ? selectedFolderId : undefined,
    collectionId: view === "collections" ? selectedCollectionId : undefined,
    favorite: view === "favorites" || undefined,
    recent: view === "recent" || undefined,
    format: formatFilter || undefined,
    availability: availabilityFilter || undefined,
    tagId: tagFilter === NURB_TAG && !onLibrary ? undefined : tagFilter || undefined,
    dateField: dateFrom || dateTo ? dateField : undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    duplicates: view === "duplicates" || undefined,
    trashed: view === "trash" || undefined,
    sort: modelSort,
    limit: 48
  }), [debouncedSearch, view, selectedFolderId, selectedCollectionId, formatFilter, availabilityFilter,
    tagFilter, onLibrary, dateFrom, dateTo, dateField, modelSort]);
  const { data, isLoading: loadingModels, isFetchingNextPage, hasNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: ["models", modelQuery],
    enabled: view !== "duplicates" && !nurbOnly,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.models({ ...modelQuery, cursor: pageParam ?? undefined }),
    getNextPageParam: (page) => page.nextCursor
  });
  const isLoading = loadingModels || (onLibrary && nurb.loading);
  const { models, total } = useMemo(() => libraryItems(
    data?.pages.flatMap(page => page.items) ?? [], data?.pages[0]?.total ?? 0,
    view, modelQuery, nurb.items, nurb.byModel
  ), [data, view, modelQuery, nurb.items, nurb.byModel]);
  const loadMore = useCallback(() => { void fetchNextPage(); }, [fetchNextPage]);
  const pagination = { loadingMore: isFetchingNextPage, hasMore: Boolean(hasNextPage), onLoadMore: loadMore };
  const duplicateQuery = useInfiniteQuery({
    queryKey: ["duplicate-groups"],
    enabled: view === "duplicates",
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.duplicateGroups(pageParam, 48),
    getNextPageParam: (page) => page.nextOffset
  });
  const duplicateGroups = useMemo(() => duplicateQuery.data?.pages.flatMap((page) => page.items) ?? [], [duplicateQuery.data]);
  const invalidate = useCallback(() => { void queryClient.invalidateQueries({ queryKey: ["models"] }); }, [queryClient]);
  const scopeButton = (kind: "folder" | "collection", id?: string) => {
    if (!remote || !id || !mirror.enabled) return null;
    if (mirror.settings?.mode === "all") return <span className="status-pill status-pill--online"><CloudCheck size={13} />{t("Kept locally")}</span>;
    const selected = kind === "folder" ? mirror.settings?.folderIds.includes(id) : mirror.settings?.collectionIds.includes(id);
    return <button className="button button--quiet" disabled={mirror.busy || !mirror.settings} onClick={async () => { try { await mirror.keepScope(kind, id, !selected); } catch (reason) { window.alert(reason instanceof Error ? reason.message : String(reason)); } }}>{selected ? <CloudCheck size={15} /> : <CloudDownload size={15} />}{t(selected ? "Stop keeping this view locally" : "Keep this view on this Desktop")}</button>;
  };
  const mirrorGridProps = remote && mirror.enabled ? {
    availableLocalProjectIds: mirror.availableProjectIds,
    localCopyMode: mirror.settings?.mode,
    localCopyBusy: mirror.busy,
    onToggleLocal: (projectId: string, keep: boolean) => mirror.keepProjects([projectId], keep),
  } : {};
  const addFolder = async () => {
    if (addingFolder) return;
    setAddingFolder(true);
    setFolderError("");
    try {
      const path = isTauri() ? await open({ directory: true, multiple: false, title: t("Choose a 3D project folder") }) : "/Users/you/New Projects";
      if (!path || Array.isArray(path)) return;
      const root = await api.addRoot(path);
      await api.startScan(root.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["roots"] }),
        queryClient.invalidateQueries({ queryKey: ["folders"] }),
        queryClient.invalidateQueries({ queryKey: ["models"] })
      ]);
    } catch (reason) {
      setFolderError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setAddingFolder(false);
    }
  };

  const activeFilters = [formatFilter, availabilityFilter, modelQuery.tagId, dateFrom || dateTo].filter(Boolean).length;
  const gridControls = (
    <>
      <FilterControl count={activeFilters} />
      <SortControl value={modelSort} onChange={setModelSort} />
      <DensityControl />
    </>
  );

  if (view === "folders") {
    return (
      <div className="split-browser">
        <aside className="tree-panel">
          <div className="tree-panel__header"><span>{t("Folders")}</span>{!remote && <button className="icon-button icon-button--tiny" onClick={() => void addFolder()} disabled={addingFolder} aria-label={t("Add folder")} title={t("Add folder")}><FolderPlus size={15} /></button>}</div>
          <button className={`tree-item tree-item--root ${!selectedFolderId ? "is-active" : ""}`} onClick={() => selectFolder()}><ChevronDown size={14} /><span>{t("All folders")}</span><small>{total}</small></button>
          {renderFolders()}
        </aside>
        <section className="content-view content-view--grid">
          <header className="view-header"><div><div className="eyebrow">{t("3D Projects / {folder}", { folder: selectedFolder?.relativePath ?? t("All folders") })}</div><h1>{selectedFolder?.name ?? t("Folders")}</h1><p>{t("{count} projects in this location", { count: total })}</p></div><div className="view-header__controls">{scopeButton("folder", selectedFolderId)}{gridControls}</div></header>
          <ModelGrid models={models} loading={isLoading} {...pagination} onChanged={invalidate} {...mirrorGridProps} /><SelectionBar mirror={mirror} />
        </section>
      </div>
    );
  }

  if (view === "collections" && !selectedCollectionId) {
    return (
      <section className="content-view collections-view">
        <header className="view-header"><div><div className="eyebrow">{t("Flexible organization")}</div><h1>{t("Collections")}</h1><p>{t("Gather related projects without moving their files.")}</p></div><button className="button button--primary" onClick={onNewCollection}><Plus size={16} /> {t("New collection")}</button></header>
        <div className="collection-cards">{collections.map((collection) => <button key={collection.id} className="collection-card" onClick={() => selectCollection(collection.id)}><div className="collection-card__art" style={{ "--collection-color": collection.color } as React.CSSProperties}><span /><span /><span /><strong>{collection.smart ? <Sparkles size={20} /> : collection.symbol.slice(0, 1).toUpperCase()}</strong></div><div><h2>{collection.name}</h2><p>{collection.smart ? `${t("Smart")} · ` : ""}{plural(collection.modelCount, "{count} project", "{count} projects")}</p></div><ArrowRight size={18} /></button>)}<button className="collection-card collection-card--new" onClick={onNewCollection}><span className="collection-card__plus"><Plus /></span><div><h2>{t("New collection")}</h2><p>{t("Start a new group")}</p></div></button></div>
      </section>
    );
  }


  if (view === "duplicates") {
    return <section className="content-view content-view--grid"><header className="view-header"><div><div className="eyebrow">{t("File and geometry matches")}</div><h1>{t("Duplicates")}</h1><p>{duplicateStats ? `${plural(duplicateStats.groups, "{count} stack", "{count} stacks")} · ${plural(duplicateStats.models, "{count} project", "{count} projects")} · ${plural(duplicateStats.redundantCopies, "{count} redundant copy", "{count} redundant copies")}` : t("Analyzing project geometry…")}</p></div><DensityControl /></header><DuplicateStacks groups={duplicateGroups} loading={duplicateQuery.isLoading} loadingMore={duplicateQuery.isFetchingNextPage} hasMore={Boolean(duplicateQuery.hasNextPage)} onLoadMore={() => { void duplicateQuery.fetchNextPage(); }} /></section>;
  }

  const title = view === "trash" ? t("Trash") : view === "saved" ? selectedSavedSearch?.name ?? t("Saved search") : search ? t("Results for “{search}”", { search }) : view === "favorites" ? t("Favorites") : view === "recent" ? t("Recent") : view === "collections" ? selectedCollection?.name ?? t("Collection") : t("Your library");
  const subtitle = view === "trash" ? t("Projects stay here until you restore or permanently delete them.") : view === "saved" ? t("{count} projects matching this saved search", { count: total }) : search ? t("{count} matching projects", { count: total }) : view === "favorites" ? t("Projects you want close at hand.") : view === "recent" ? t("Projects you added, changed, or opened recently.") : view === "collections" ? selectedCollection?.smart ? t("{count} projects matching this collection’s rules", { count: total }) : t("{count} projects from across your folders", { count: total }) : plural(total, "{count} project in your library", "{count} projects in your library");
  const firstUseEmpty = view === "library" && !search && !activeFilters && !isLoading && total === 0 && roots.every((root) => root.modelCount === 0);
  return (
    <section className={`content-view content-view--grid ${view === "library" && !search ? "library-home" : ""}`}>
      <header className="view-header"><div><div className="eyebrow">{view === "library" ? librarySource : t(view === "favorites" ? "Favorites" : view === "recent" ? "Recent" : view === "saved" ? "Saved search" : "Collections")}</div><h1>{title}</h1><p>{subtitle}</p></div><div className="view-header__controls">
        {remote && view === "library" && <button className="button button--quiet" title={t("Remote library")} onClick={() => {
          window.location.hash = "remote-library";
          selectView("settings");
        }}>
          {mirror.error || mirror.settings?.lastError ? <TriangleAlert size={15} /> : <HardDrive size={15} />}
          {t(!mirror.enabled ? "Online only" : mirror.settings?.mode === "selected" ? "Selected projects" : "Entire library")}
        </button>}
        {view === "collections" && scopeButton("collection", selectedCollectionId)}{view === "saved" && selectedSavedSearch && <><button className="icon-button" title={t("Rename saved search")} aria-label={t("Rename saved search")} onClick={async () => { const name = window.prompt(t("Name this search"), selectedSavedSearch.name); if (!name?.trim()) return; await api.saveSavedSearch({ id: selectedSavedSearch.id, name: name.trim(), query: selectedSavedSearch.query }); await queryClient.invalidateQueries({ queryKey: ["saved-searches"] }); }}><Pencil size={15} /></button><button className="icon-button" title={t("Delete saved search")} aria-label={t("Delete saved search")} onClick={async () => { await api.deleteSavedSearch(selectedSavedSearch.id); await queryClient.invalidateQueries({ queryKey: ["saved-searches"] }); selectView("library"); }}><Trash2 size={16} /></button></>}{gridControls}</div></header>
      {view === "library" && !search && collections.length > 0 && <div className="home-collections"><div className="section-heading"><h2>{t("Collections")}</h2><button onClick={() => useAppStore.getState().selectView("collections")}>{t("View all")} <ArrowRight size={14} /></button></div><div className="home-collection-row">{collections.slice(0, 4).map((collection) => <button key={collection.id} onClick={() => selectCollection(collection.id)}><span style={{ background: collection.color }}>{collection.symbol.slice(0, 1).toUpperCase()}</span><div><strong>{collection.name}</strong><small>{plural(collection.modelCount, "{count} project", "{count} projects")}</small></div></button>)}</div><div className="section-heading section-heading--models"><h2>{sortLabel(modelSort)}</h2><span>{t("{count} total", { count: total })}</span></div></div>}
      {firstUseEmpty ? <FirstLibraryState roots={roots} addingFolder={addingFolder} error={folderError} onAddFolder={() => void addFolder()} onNewProject={onNewProject} remote={remote} /> : <ModelGrid models={models} loading={isLoading} {...pagination} context={view === "recent" ? "date" : search ? "format" : "folder"} onChanged={invalidate} trashed={view === "trash"} {...mirrorGridProps} />}{view !== "trash" && !firstUseEmpty && <SelectionBar mirror={mirror} />}
    </section>
  );
}
