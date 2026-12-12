import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, ArrowUpRight, Box, Camera, Check, ChevronDown, CloudCheck, CloudDownload, Copy, Crosshair, Ellipsis, ExternalLink, Eye, FileBox, FolderOpen,
  GitBranch, Grid2X2, Heart, Layers3, LoaderCircle, NotebookText, Package, PanelRightClose, PanelRightOpen, Pencil, Plus, QrCode, RotateCcw, Save, ScanSearch, Scissors, Star, Tags, Trash2, TriangleAlert, X
} from "lucide-react";
import { save as chooseSavePath } from "@tauri-apps/plugin-dialog";
import { useAppStore } from "../../app/store";
import { ModelViewer, type ModelView, type ViewerGeometry, type ViewerObject } from "../../components/ModelViewer";
import { api, backendMode, currentBackendConnection, isTauri } from "../../lib/tauri/api";
import { formatBytes, formatDate, formatDimensions, formatNumber, titleCase } from "../../lib/format";
import { enabledSlicers, parseSlicerConfig } from "../../lib/slicers";
import { SlicerIcon } from "../../components/SlicerIcon";
import type { SlicerApplication } from "../../types";
import { intlLocale, plural, t } from "../../lib/i18n";
import { ProjectDocumentationSections } from "./ProjectDocumentationSections";
import { AddProjectFilesDialog, ConsolidateProjectDialog } from "../../components/ProjectStorageDialogs";
import { usePopover } from "../../components/usePopover";
import { InspectorSection } from "./InspectorSection";
import { PrintSection } from "./PrintSection";
import "./model-detail.css";
import { ProjectQrDialog, type ProjectQrReadiness } from "./ProjectQrDialog";
import { useNurb } from "../nurb/NurbProvider";
import { useRemoteMirror } from "../mirror/useRemoteMirror";

const DesktopPhotoRoom = lazy(() => import("../photo-room/DesktopPhotoRoom").then((module) => ({ default: module.DesktopPhotoRoom })));

function OpenInSlicer({ assetId, disabled, applications, defaultId }: { assetId?: string; disabled: boolean; applications: SlicerApplication[]; defaultId?: string }) {
  const { open, setOpen, rootRef, triggerRef, close } = usePopover();
  const primary = applications.find(application => application.id === defaultId) ?? applications[0];
  const launch = (application?: SlicerApplication) => {
    if (assetId) void api.openAsset(assetId, application?.path);
    if (open) close();
  };
  return <div className="open-slicer" ref={rootRef}>
    <button className="open-slicer__main" disabled={disabled} onClick={() => launch(primary)}>
      {primary ? <SlicerIcon application={primary} size={21} /> : <ExternalLink size={16} />}
      <span>{primary ? t("Open in {name}", { name: primary.name }) : t("Open in default app")}</span>
    </button>
    {primary && <button className="open-slicer__toggle" ref={triggerRef} disabled={disabled} onClick={() => setOpen(!open)}
      aria-label={t("Choose slicer")} title={t("Choose slicer")} aria-expanded={open}><ChevronDown size={16} /></button>}
    {open && <div className="open-slicer__menu">
      <div className="open-slicer__menu-label">{t("Open with")}</div>
      {applications.map(application => <button key={application.id} onClick={() => launch(application)}>
        <SlicerIcon application={application} size={25} />
        <span><strong>{application.name}</strong><small>{t(application.id === defaultId ? "Default slicer" : "Configured slicer")}</small></span>
        {application.id === primary?.id && <Check size={14} />}
      </button>)}
      <div className="open-slicer__separator" />
      <button onClick={() => launch()}><span className="open-slicer__system"><ExternalLink size={14} /></span>
        <span><strong>{t("System default")}</strong><small>{t("Use the operating system association")}</small></span>
      </button>
    </div>}
  </div>;
}

function CollectionPicker({ modelId, selected }: { modelId: string; selected: string[] }) {
  const queryClient = useQueryClient();
  const { data: collections = [] } = useQuery({ queryKey: ["collections"], queryFn: api.collections });
  const toggle = async (collectionId: string) => {
    if (selected.includes(collectionId)) await api.removeFromCollection(collectionId, [modelId]);
    else await api.addToCollection(collectionId, [modelId]);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["model", modelId] }),
      queryClient.invalidateQueries({ queryKey: ["collections"] })
    ]);
  };
  const manual = collections.filter((collection) => !collection.smart);
  if (!manual.length) return <p className="quiet-copy">{t("Create a manual collection to organize this project without moving its files.")}</p>;
  return <div className="collection-checklist">{manual.map((collection) => <button key={collection.id} onClick={() => toggle(collection.id)}><span className="collection-color" style={{ background: collection.color }} />{collection.name}<span className={`check-box ${selected.includes(collection.id) ? "is-checked" : ""}`}>{selected.includes(collection.id) && <Check size={12} />}</span></button>)}</div>;
}

const tagColors = ["#ff5a36", "#2f8f64", "#8f6ac8", "#d59b2f", "#397aa8", "#b75276"];

function TagEditor({ modelId, selected, automaticNurb }: { modelId: string; automaticNurb: boolean; selected: Array<{ id: string; name: string; color: string }> }) {
  const queryClient = useQueryClient();
  const { data: tags = [] } = useQuery({ queryKey: ["tags"], queryFn: api.tags });
  const [name, setName] = useState("");
  const update = async (ids: string[]) => {
    await api.setModelTags(modelId, ids);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["model", modelId] }),
      queryClient.invalidateQueries({ queryKey: ["tags"] }),
      queryClient.invalidateQueries({ queryKey: ["models"] }),
      queryClient.invalidateQueries({ queryKey: ["collections"] })
    ]);
  };
  const toggle = (id: string) => void update(selected.some((tag) => tag.id === id) ? selected.filter((tag) => tag.id !== id).map((tag) => tag.id) : [...selected.map((tag) => tag.id), id]);
  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const existing = tags.find((tag) => tag.name.localeCompare(trimmed, undefined, { sensitivity: "accent" }) === 0);
    const tag = existing ?? await api.saveTag({ name: trimmed, color: tagColors[tags.length % tagColors.length] });
    if (!selected.some((item) => item.id === tag.id)) await update([...selected.map((item) => item.id), tag.id]);
    setName("");
  };
  const suggestions = tags.filter(tag => !selected.some(item => item.id === tag.id));
  return <div className="tag-editor">
    <div className="tag-chips">
      {automaticNurb && <span className="nurb-badge">Nurb</span>}
      {selected.map(tag => <button key={tag.id} style={{ "--tag-color": tag.color } as React.CSSProperties} onClick={() => toggle(tag.id)}>{tag.name}<X size={11} /></button>)}
      {!automaticNurb && !selected.length && <span className="quiet-copy">{t("No tags yet.")}</span>}
    </div>
    <form onSubmit={create} className="tag-add">
      <input value={name} onChange={(event) => setName(event.target.value)} list={`tags-${modelId}`} placeholder={t("Add or create a tag…")} maxLength={40} />
      <datalist id={`tags-${modelId}`}>{suggestions.map(tag => <option key={tag.id} value={tag.name} />)}</datalist>
      <button type="submit" className="icon-button" disabled={!name.trim()} aria-label={t("Add tag")}><Plus size={15} /></button>
    </form>
    {suggestions.length > 0 && <div className="tag-suggestions">{suggestions.slice(0, 8).map(tag => <button key={tag.id} onClick={() => toggle(tag.id)}><span style={{ background: tag.color }} />{tag.name}</button>)}</div>}
  </div>;
}

export function ModelDetailView({ modelId }: { modelId: string }) {
  const nurb = useNurb().byModel.get(modelId);
  const queryClient = useQueryClient();
  const selectModel = useAppStore((state) => state.selectModel);
  const remote = backendMode() === "remote";
  const connection = currentBackendConnection();
  const mirror = useRemoteMirror();
  const availableLocally = mirror.availableProjectIds.has(modelId);
  const canOpenOriginal = !remote || availableLocally;
  const companion = useQuery({
    queryKey: ["companion-status"],
    queryFn: api.companionStatus,
    enabled: !remote,
    retry: false,
  });
  const handoffServerId = remote ? connection?.serverId : companion.data?.serverId;
  const handoffReadiness: ProjectQrReadiness = remote
    ? handoffServerId ? "ready" : "unavailable"
    : companion.isError
      ? "unavailable"
      : !companion.data?.running
        ? "access-off"
        : companion.data.devices.length === 0
          ? "unpaired"
          : "ready";
  const [loadSecondary, setLoadSecondary] = useState(false);
  useEffect(() => {
    setLoadSecondary(false);
    const timer = window.setTimeout(() => setLoadSecondary(true), 200);
    return () => window.clearTimeout(timer);
  }, [modelId]);
  const { data: model, isLoading, error } = useQuery({ queryKey: ["model", modelId], queryFn: () => api.model(modelId) });
  const { data: related = [] } = useQuery({ queryKey: ["related-models", modelId], queryFn: () => api.relatedModels(modelId), enabled: loadSecondary });
  const { data: preferences = {} } = useQuery({ queryKey: ["preferences"], queryFn: api.preferences });
  const slicerConfig = useMemo(() => parseSlicerConfig(preferences), [preferences]);
  const customSlicerKey = slicerConfig.customApps.map((app) => `${app.id}:${app.path}`).join("|");
  const { data: slicerApplications = [] } = useQuery({ queryKey: ["slicers", customSlicerKey], queryFn: () => api.slicers(slicerConfig.customApps), staleTime: Infinity });
  const availableSlicers = useMemo(() => enabledSlicers(slicerConfig, slicerApplications), [slicerApplications, slicerConfig]);
  const [activeAssetId, setActiveAssetId] = useState<string>();
  const [resetSignal, setResetSignal] = useState(0);
  const [cameraView, setCameraView] = useState<ModelView>("iso");
  const [plateChoice, setPlateChoice] = useState<{ assetId: string; index?: number }>();
  const [viewerGeometry, setViewerGeometry] = useState<ViewerGeometry>();
  const [viewerObjects, setViewerObjects] = useState<ViewerObject[]>([]);
  const [selectedObjectId, setSelectedObjectId] = useState<number>();
  const [isolatedObjectId, setIsolatedObjectId] = useState<number>();
  const [focusObjectId, setFocusObjectId] = useState<number>();
  const [focusSignal, setFocusSignal] = useState(0);
  const { open: objectsOpen, setOpen: setObjectsOpen, rootRef: objectsRoot, triggerRef: objectsTrigger } = usePopover();
  const actions = usePopover();
  const [inspectorHidden, setInspectorHidden] = useState(false);
  const [hideBuildPlate, setHideBuildPlate] = useState(false);
  const bedLabel = hideBuildPlate ? t("Show print bed") : t("Hide print bed");
  const [previewError, setPreviewError] = useState("");
  const [notes, setNotes] = useState("");
  const [splitAssetIds, setSplitAssetIds] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);
  const [addingFiles, setAddingFiles] = useState(false);
  const [consolidating, setConsolidating] = useState(false);
  const [projectQrOpen, setProjectQrOpen] = useState(false);
  const [photoRoomOpen, setPhotoRoomOpen] = useState(false);
  useEffect(() => {
    if (model) {
      setActiveAssetId(model.primaryAssetId ?? model.assets[0]?.id);
      setSplitAssetIds([]);
    }
  }, [model?.id, model?.primaryAssetId]);
  useEffect(() => setNotes(model?.notes ?? ""), [model?.id, model?.notes]);
  const activeAsset = model?.assets.find((asset) => asset.id === (activeAssetId ?? model.primaryAssetId)) ?? model?.assets[0];
  const viewerPlates = activeAsset?.metadata.threeMf?.plates ?? [];
  // An explicit choice of "all" differs from the initial single-plate preview.
  const validChoice = plateChoice && plateChoice.assetId === activeAsset?.id &&
    (plateChoice.index == null || viewerPlates.some(plate => plate.index === plateChoice.index));
  const activePlateIndex = viewerPlates.length < 2 ? undefined : validChoice
    ? plateChoice.index
    : viewerPlates.find(plate => plate.objectCount > 0)?.index ?? viewerPlates[0].index;
  const setActivePlateIndex = (index?: number) => {
    if (activeAsset) setPlateChoice({ assetId: activeAsset.id, index });
  };
  useEffect(() => {
    setViewerGeometry(undefined);
    setPreviewError("");
    setViewerObjects([]);
    setSelectedObjectId(undefined);
    setIsolatedObjectId(undefined);
    setFocusObjectId(undefined);
    setObjectsOpen(false);
  }, [activeAsset?.id, activePlateIndex, setObjectsOpen]);
  const selectedObject = viewerObjects.find((object) => object.id === selectedObjectId);
  const selectObject = (objectId?: number) => {
    if (!objectId) {
      setSelectedObjectId(undefined);
      setFocusObjectId(undefined);
      if (isolatedObjectId) {
        setIsolatedObjectId(undefined);
        setResetSignal((value) => value + 1);
      }
      return;
    }
    setSelectedObjectId(objectId);
  };
  const focusObject = (objectId: number) => {
    setSelectedObjectId(objectId);
    setFocusObjectId(objectId);
    setFocusSignal((value) => value + 1);
  };
  const isolateObject = (objectId: number) => {
    setSelectedObjectId(objectId);
    setIsolatedObjectId(objectId);
    setFocusObjectId(objectId);
    setFocusSignal((value) => value + 1);
  };
  const showAllObjects = () => {
    setIsolatedObjectId(undefined);
    setFocusObjectId(undefined);
    setResetSignal((value) => value + 1);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || addingFiles || consolidating || projectQrOpen) return;
      if (photoRoomOpen) setPhotoRoomOpen(false);
      else if (selectedObjectId) selectObject(undefined);
      else if (inspectorHidden) setInspectorHidden(false);
      else selectModel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [addingFiles, consolidating, projectQrOpen, photoRoomOpen, selectedObjectId, isolatedObjectId, inspectorHidden, selectModel]);
  const favorite = useMutation({ mutationFn: () => api.toggleFavorite(modelId), onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["model", modelId] }); queryClient.invalidateQueries({ queryKey: ["models"] }); } });
  const refreshProject = async () => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["model"] }), queryClient.invalidateQueries({ queryKey: ["models"] }), queryClient.invalidateQueries({ queryKey: ["related-models"] }), queryClient.invalidateQueries({ queryKey: ["duplicate-groups"] })]);
  };
  const splitFiles = async () => {
    const name = window.prompt(t("Name the new project"));
    if (!name?.trim()) return;
    const newId = await api.splitProject(modelId, splitAssetIds, name.trim());
    await refreshProject();
    selectModel(newId);
  };
  const exportPackage = async () => {
    if (!model || !isTauri()) return;
    const filename = `${model.displayName.replace(/[\\/:*?"<>|]/g, "_")}.volumproject`;
    const path = await chooseSavePath({ defaultPath: filename, filters: [{ name: t("Volum project package"), extensions: ["volumproject"] }] });
    if (!path) return;
    setExporting(true);
    try {
      await api.exportProjectPackage(model.id, path.endsWith(".volumproject") ? path : `${path}.volumproject`);
    } catch (reason) {
      window.alert(reason instanceof Error ? reason.message : String(reason));
    } finally { setExporting(false); }
  };
  const renameProject = async () => {
    if (!model) return;
    const name = window.prompt(t(model.storageMode === "managed" ? "Rename project and managed folder" : "Rename project"), model.displayName);
    if (!name?.trim() || name.trim() === model.displayName) return;
    try { await api.renameProject(model.id, name.trim()); await refreshProject(); }
    catch (reason) { window.alert(reason instanceof Error ? reason.message : String(reason)); }
  };
  const trashProject = async () => {
    if (!model || !window.confirm(t(model.storageMode === "managed" ? "Move this project and its folder to Volum Trash?" : "Move this project to Volum Trash? Its linked files will stay where they are."))) return;
    try { await api.trashProject(model.id); await refreshProject(); selectModel(); }
    catch (reason) { window.alert(reason instanceof Error ? reason.message : String(reason)); }
  };
  const toggleLocalCopy = async (keep: boolean) => {
    try { await mirror.keepProjects([modelId], keep); }
    catch (reason) { window.alert(reason instanceof Error ? reason.message : String(reason)); }
  };

  if (isLoading) return <div className="detail-loading"><LoaderCircle className="spin" /><span>{t("Preparing project…")}</span></div>;
  if (error || !model) return <div className="empty-state"><TriangleAlert /><h2>{t("Couldn’t open this project")}</h2><p>{error instanceof Error ? error.message : t("The project may have moved.")}</p><button className="button" onClick={() => selectModel()}>{t("Back to library")}</button></div>;

  const automaticNurb = Boolean(nurb) && !model.tags.some(tag => tag.name.toLowerCase() === "nurb");
  const tagCount = model.tags.length + Number(automaticNurb);
  const canAddFiles = !remote || model.storageMode === "managed";
  const location = [model.rootName, model.relativeFolder].filter(Boolean).join(" / ");
  const metadata = activeAsset?.metadata;
  const profile = metadata?.threeMf;
  const triangles = activePlateIndex != null ? viewerGeometry?.triangleCount : metadata?.triangleCount || viewerGeometry?.triangleCount;
  const dimensions = activePlateIndex != null ? viewerGeometry?.dimensionsMm : metadata?.dimensionsMm ?? viewerGeometry?.dimensionsMm ?? model.dimensionsMm;
  const inspectorLabel = inspectorHidden ? t("Show project details") : t("Hide project details");
  return (
    <div className={`model-detail${inspectorHidden ? " model-detail--focus" : ""}`}>
      <section className="model-detail__stage">
        <div className="detail-toolbar">
          <button className="button button--floating" onClick={() => selectModel()}><ArrowLeft size={17} /> {t("Go back")}</button>
            <div className="detail-toolbar__right detail-toolbar__actions">
              <button className="button button--floating button--icon" disabled={!activeAsset} onClick={() => setPhotoRoomOpen(true)} aria-label={t("Open Photo Room")} title={t("Open Photo Room")}><Camera size={16} /></button>
              <button className="button button--floating button--icon" disabled={!remote && companion.isLoading} onClick={() => setProjectQrOpen(true)} aria-label={t("Open on phone")} title={t("Open on phone")}><QrCode size={16} /></button>
             <button className={`button button--floating button--icon ${model.favorite ? "is-favorite" : ""}`} onClick={() => favorite.mutate()} aria-label={t("Favorite")} title={t("Favorite")}><Heart size={17} fill={model.favorite ? "currentColor" : "none"} /></button>
              <button className="button button--floating button--icon inspector-toggle" aria-label={inspectorLabel} title={inspectorLabel}
                aria-controls="project-inspector" aria-expanded={!inspectorHidden} onClick={() => setInspectorHidden(hidden => !hidden)}>
                {inspectorHidden ? <PanelRightOpen /> : <PanelRightClose />}
              </button>
            </div>
        </div>
        <div className="viewer-wrap">
          {activeAsset ? <ModelViewer hideBuildPlate={hideBuildPlate} assetId={activeAsset?.id} extension={activeAsset?.extension ?? model.primaryExtension} modelId={model.id} plateIndex={activePlateIndex} revision={activeAsset?.modifiedAt} resetSignal={resetSignal} view={cameraView} selectedObjectId={selectedObjectId} isolatedObjectId={isolatedObjectId} focusObjectId={focusObjectId} focusSignal={focusSignal} onObjectSelect={selectObject} onObjects={setViewerObjects} onError={setPreviewError} onGeometry={setViewerGeometry} />
            : <div className="viewer-loading"><Box size={18} />{t("Empty project")}</div>}
          {previewError && <div className="viewer-error"><TriangleAlert size={15} />{previewError}</div>}
          {viewerObjects.length > 1 && <div className="viewer-object-menu" ref={objectsRoot}>
            <button type="button" className="viewer-object-menu__toggle" ref={objectsTrigger} aria-expanded={objectsOpen} onClick={() => setObjectsOpen((open) => !open)}><Layers3 size={15} />{plural(viewerObjects.length, "{count} object", "{count} objects")}<ChevronDown size={13} /></button>
            {objectsOpen && <div className="viewer-object-menu__list">{viewerObjects.map((object) => <button type="button" key={object.id} className={selectedObjectId === object.id ? "is-selected" : ""} onClick={() => { selectObject(object.id); setObjectsOpen(false); }}><Box size={15} /><span><strong>{object.name || t("Object {number}", { number: object.id })}</strong><small>{object.dimensions.map((value) => `${formatNumber(value)} mm`).join(" × ")}</small></span>{selectedObjectId === object.id && <Check size={13} />}</button>)}</div>}
          </div>}
          {selectedObject && <section className="viewer-object-inspector" aria-label={t("Selected object details")}>
            <header><div><span>{t("OBJECT {current} OF {count}", { current: selectedObject.id, count: viewerObjects.length })}</span><strong>{selectedObject.name || t("Object {number}", { number: selectedObject.id })}</strong></div><button type="button" aria-label={t("Clear object selection")} onClick={() => selectObject(undefined)}><X size={14} /></button></header>
            <div className="viewer-object-inspector__metrics"><div><span>{t("X · WIDTH")}</span><strong>{formatNumber(selectedObject.dimensions[0])} mm</strong></div><div><span>{t("Y · DEPTH")}</span><strong>{formatNumber(selectedObject.dimensions[1])} mm</strong></div><div><span>{t("Z · HEIGHT")}</span><strong>{formatNumber(selectedObject.dimensions[2])} mm</strong></div></div>
            <p>{t("{triangles} triangles · Base Z {z} mm", { triangles: formatNumber(selectedObject.triangleCount), z: formatNumber(selectedObject.bounds[2]) })}</p>
            <div className="viewer-object-inspector__actions"><button type="button" onClick={() => focusObject(selectedObject.id)}><Crosshair size={14} />{t("Fit to view")}</button>{viewerObjects.length > 1 && (isolatedObjectId ? <button type="button" className="is-primary" onClick={showAllObjects}><Layers3 size={14} />{t("Show all")}</button> : <button type="button" className="is-primary" onClick={() => isolateObject(selectedObject.id)}><Eye size={14} />{t("Inspect alone")}</button>)}</div>
          </section>}
          {activeAsset && <div className="viewer-control-dock">
            {viewerPlates.length > 1 && <label className="viewer-plate-select"><Box size={14} /><select value={activePlateIndex ?? ""} onChange={(event) => setActivePlateIndex(event.target.value ? Number(event.target.value) : undefined)} aria-label={t("3MF plate")}><option value="">{t("All plates")}</option>{viewerPlates.map((plate) => <option key={plate.index} value={plate.index}>{t("Plate {index}", { index: plate.index })}</option>)}</select></label>}
            {viewerGeometry?.hasBuildPlate && <button className="viewer-bed-button" aria-pressed={!hideBuildPlate}
              title={bedLabel} aria-label={bedLabel} onClick={() => setHideBuildPlate(hidden => !hidden)}>
              <Grid2X2 size={16} />
            </button>}
            <div className="viewer-view-controls" role="group" aria-label={t("Model view")}>{(["iso", "front", "side", "top"] as ModelView[]).map((view) => <button type="button" key={view} className={cameraView === view ? "is-active" : ""} aria-pressed={cameraView === view} onClick={() => { setCameraView(view); setResetSignal(value => value + 1); }}>{t(view === "iso" ? "Isometric" : view === "front" ? "Front" : view === "side" ? "Side" : "Top")}</button>)}</div>
            <button type="button" className="viewer-reset-button" onClick={() => { setCameraView("iso"); setResetSignal((value) => value + 1); }} aria-label={t("Reset view")} title={t("Reset view")}><RotateCcw size={15} /></button>
          </div>}
        </div>
        {model.assets.length > 1 && <div className="variant-strip">{model.assets.map((asset) => <button className={asset.id === activeAsset?.id ? "is-active" : ""} key={asset.id} title={asset.filename} aria-label={asset.filename} aria-pressed={asset.id === activeAsset?.id} onClick={() => { setActiveAssetId(asset.id); setPreviewError(""); }}><FileBox size={16} /><span>{asset.extension.toUpperCase()}</span></button>)}</div>}
      </section>
      <aside id="project-inspector" className="model-detail__inspector" hidden={inspectorHidden}>
        <header className="inspector-header">
          <div className="inspector-path">
            <span className="eyebrow">{activeAsset ? activeAsset.extension.toUpperCase() : t("Empty project")}</span>
            <button className="breadcrumb-button" title={location} onClick={() => useAppStore.getState().selectFolder(model.folderId)}>
              <FolderOpen size={15} /><span>{location}</span>
            </button>
            {canOpenOriginal && activeAsset && <button className="icon-button" disabled={activeAsset.missing} title={t("Reveal file")}
              aria-label={t("Reveal file")} onClick={() => void api.revealAsset(activeAsset.id)}><ArrowUpRight size={16} /></button>}
            <div className="project-actions" ref={actions.rootRef}>
              <button className="icon-button" ref={actions.triggerRef} aria-expanded={actions.open}
                title={t("More actions")} aria-label={t("More actions")} onClick={() => actions.setOpen(!actions.open)}>
                <Ellipsis size={20} />
              </button>
              {actions.open && <div className="project-actions__menu" onClick={actions.close}>
                <button onClick={() => void renameProject()}><Pencil size={15} />{t("Rename project")}</button>
                {!remote && model.storageMode === "linked" && <button onClick={() => setConsolidating(true)}>
                  <FolderOpen size={15} />{t("Organize in Volum")}</button>}
                {!remote && <button disabled={exporting || !isTauri()} onClick={() => void exportPackage()}>
                  <Package size={15} />{t(exporting ? "Exporting…" : "Export package")}</button>}
                {remote && mirror.enabled && mirror.settings?.mode === "selected" && availableLocally &&
                  <button disabled={mirror.busy} onClick={() => void toggleLocalCopy(false)}>
                    <CloudCheck size={15} />{t("Remove local copy")}</button>}
                <button className="button--danger" onClick={() => void trashProject()}><Trash2 size={15} />{t("Trash")}</button>
              </div>}
            </div>
          </div>
          {nurb && <span className="nurb-badge" title={nurb.path}>Nurb · {nurb.name}</span>}
          <h1 title={model.displayName}>{model.displayName}</h1>
          {!activeAsset && canAddFiles ? (
            <button className="button button--primary button--full" onClick={() => setAddingFiles(true)}><Plus size={16} />{t("Add files")}</button>
          ) : !canOpenOriginal && mirror.enabled && mirror.settings ? (
            <button className="button button--primary button--full" disabled={mirror.busy} onClick={() => {
              if (mirror.settings?.mode === "selected") void toggleLocalCopy(true);
              else void mirror.syncNow().catch(reason => window.alert(reason instanceof Error ? reason.message : String(reason)));
            }}>
              <CloudDownload size={16} />{mirror.settings.mode === "selected" ? t("Keep on this Desktop") : t("Download local files")}
            </button>
          ) : <OpenInSlicer assetId={activeAsset?.id} disabled={!activeAsset || activeAsset.missing || !canOpenOriginal}
            applications={availableSlicers} defaultId={slicerConfig.defaultId} />}
        </header>
        <div className="inspector-scroll">
          {activeAsset && <dl className="metadata-list inspector-overview">
            <div><dt>{t("Dimensions")}</dt><dd>{dimensions ? formatDimensions(dimensions) : "—"}</dd></div>
            {profile?.printer && <div><dt>{t("Printer")}</dt><dd>{profile.printer}</dd></div>}
            {profile?.layerHeightMm != null && <div><dt>{t("Layer height")}</dt><dd>{formatNumber(profile.layerHeightMm)} mm</dd></div>}
            {activeAsset.missing && <div className="missing-asset"><TriangleAlert size={16} />{t("File unavailable")}</div>}
          </dl>}
          <PrintSection modelId={model.id} asset={activeAsset} estimate={model.estimate}
            selectedPlateIndex={activePlateIndex} onSelectPlate={setActivePlateIndex} />
          <InspectorSection title={t("Files")} icon={<Layers3 size={16} />}
            hint={model.assets.length === 1 ? `1 · ${formatBytes(model.assets[0].byteSize)}` : String(model.assets.length)}>
              <div className="asset-list asset-list--project">{model.assets.map((asset) => <div key={asset.id} className={asset.id === activeAsset?.id ? "is-active" : ""}>{!remote && model.storageMode === "linked" && model.assets.length > 1 ? <label className="asset-select"><input type="checkbox" checked={splitAssetIds.includes(asset.id)} onChange={(event) => setSplitAssetIds((current) => event.target.checked ? [...current, asset.id] : current.filter((id) => id !== asset.id))} aria-label={t("Select {filename}", { filename: asset.filename })} /></label> : <span className="asset-select-spacer" />}<button className="asset-list__main" onClick={() => setActiveAssetId(asset.id)}><span className="file-icon">{asset.extension.toUpperCase()}</span><span><strong>{asset.filename}</strong><small>{formatBytes(asset.byteSize)} · {t(titleCase(asset.role))} · {t(titleCase(asset.parseStatus))}</small></span></button>{!remote && <button className="icon-button icon-button--tiny" title={t("Rename file")} aria-label={t("Rename {filename}", { filename: asset.filename })} onClick={async () => { const name = window.prompt(t("Rename file (extension is protected)"), asset.filename); if (!name?.trim() || name.trim() === asset.filename) return; try { await api.renameProjectFile(asset.id, name.trim()); await refreshProject(); } catch (reason) { window.alert(reason instanceof Error ? reason.message : String(reason)); } }}><Pencil size={13} /></button>}{!remote && <button className={`icon-button icon-button--tiny ${asset.id === model.primaryAssetId ? "is-favorite" : ""}`} disabled={asset.id === model.primaryAssetId || asset.missing} title={t(asset.id === model.primaryAssetId ? "Primary preview" : asset.missing ? "File unavailable" : "Use as primary preview")} onClick={async () => { await api.setProjectPrimary(model.id, asset.id); await refreshProject(); }}><Star size={13} fill={asset.id === model.primaryAssetId ? "currentColor" : "none"} /></button>}</div>)}</div>
              {!remote && model.storageMode === "linked" && splitAssetIds.length > 0 && splitAssetIds.length < model.assets.length && <button className="button button--quiet button--full" onClick={() => void splitFiles()}><Scissors size={14} /> {t("Split selected files into a new project")}</button>}
            {canAddFiles && <button className="button button--quiet" onClick={() => setAddingFiles(true)}>
              <Plus size={15} />{t("Add files")}</button>}
            {activeAsset && <dl className="metadata-list file-metadata">
              <div><dt>{t("Modified")}</dt><dd>{formatDate(activeAsset.modifiedAt)}</dd></div>
              {activePlateIndex == null && metadata?.surfaceAreaMm2 != null && <div><dt>{t("Surface area")}</dt><dd>{formatNumber(metadata.surfaceAreaMm2, { maximumFractionDigits: 1 })} mm²</dd></div>}
              {activePlateIndex == null && metadata?.volumeMm3 != null && <div><dt>{t("Volume")}</dt><dd>{formatNumber(metadata.volumeMm3, { maximumFractionDigits: 1 })} mm³</dd></div>}
              {!!triangles && <div><dt>{t("Triangles")}</dt><dd>{triangles.toLocaleString(intlLocale)}</dd></div>}
            </dl>}
          {related.length > 0 && <InspectorSection nested title={t("Copies & versions · {count}", { count: related.length })} icon={<GitBranch size={16} />}><div className="related-models">{related.map((item) => <div className="related-models__row" key={item.id}><button onClick={() => selectModel(item.id)}><span className={`related-models__icon is-${item.relationship}`}>{item.relationship === "duplicate" ? <Copy size={14} /> : item.relationship === "geometry" ? <ScanSearch size={14} /> : <GitBranch size={14} />}</span><span><strong>{item.displayName}</strong><small>{t(item.relationship === "duplicate" ? "Exact duplicate" : item.relationship === "geometry" ? "Same geometry" : "Possible version")} · {item.relativeFolder || t("Library root")}</small></span><span className="file-pill">{item.primaryExtension.toUpperCase()}</span></button>{!remote && <button className="icon-button icon-button--tiny" title={t("Add to this project")} aria-label={t("Add {name} to this project", { name: item.displayName })} onClick={async () => { if (!window.confirm(t("Bundle this project and transfer its organization metadata?"))) return; await api.mergeProjects(model.id, [item.id]); await refreshProject(); }}><Layers3 size={14} /></button>}</div>)}</div></InspectorSection>}
          </InspectorSection>
          <InspectorSection title={t("Organization")} icon={<Tags size={16} />}>
            <h3>{t("Tags")}{tagCount > 0 && ` · ${tagCount}`}</h3>
            <TagEditor modelId={model.id} selected={model.tags} automaticNurb={automaticNurb} />
            <h3>{t("Collections")}</h3>
            <CollectionPicker modelId={model.id} selected={model.collectionIds} />
          </InspectorSection>
          <InspectorSection title={t("Notes & documentation")} icon={<NotebookText size={16} />}>
            <textarea className="notes-field" aria-label={t("Notes")} value={notes} onChange={(event) => setNotes(event.target.value)}
              placeholder={t("Add print settings, assembly notes, or anything useful…")} />
            {notes !== model.notes && <button className="button button--quiet button--full" onClick={async () => {
              await api.saveNotes(model.id, notes);
              queryClient.invalidateQueries({ queryKey: ["model", model.id] });
            }}><Save size={15} /> {t("Save notes")}</button>}
            <ProjectDocumentationSections key={model.id} modelId={model.id} assets={model.assets} />
          </InspectorSection>
        </div>
      </aside>
      {addingFiles && <AddProjectFilesDialog model={model} onClose={() => setAddingFiles(false)} onComplete={refreshProject} />}
      {consolidating && <ConsolidateProjectDialog model={model} onClose={() => setConsolidating(false)} onComplete={refreshProject} />}
      {projectQrOpen && <ProjectQrDialog
        serverId={handoffServerId}
        projectId={model.id}
        projectName={model.displayName}
        readiness={handoffReadiness}
        onClose={() => setProjectQrOpen(false)}
        onOpenCompanion={remote ? undefined : () => {
          setProjectQrOpen(false);
          window.location.hash = "companion";
          useAppStore.getState().selectView("settings");
        }}
      />}
      {photoRoomOpen && <Suspense fallback={<div className="detail-loading"><LoaderCircle className="spin" /><span>{t("Opening Photo Room…")}</span></div>}><DesktopPhotoRoom
        modelId={model.id}
        modelName={model.displayName}
        assetId={activeAsset?.id}
        extension={activeAsset?.extension ?? model.primaryExtension}
        revision={activeAsset?.modifiedAt}
        plateIndex={activePlateIndex}
        onClose={() => setPhotoRoomOpen(false)}
      /></Suspense>}
    </div>
  );
}
