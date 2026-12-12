import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Check, CircleAlert, FileImage, LoaderCircle, Search, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cancelUpload, requestJson, uploadProjectPhoto } from "../../lib/transport";
import { useDebouncedSearch } from "../../lib/useDebouncedSearch";
import { isDemoCredential } from "../../lib/demo";
import { notifyCompletion } from "../../lib/notifications";
import { localizedError, t, useLanguage } from "../../lib/i18n";
import type {
  CompanionPage,
  Credential,
  ProjectDocumentation,
  ProjectSummary,
  UploadProgress,
} from "../../types";

export function QuickCapturePanel({
  credential,
  enabled,
  connected,
  onOpen,
}: {
  credential: Credential;
  enabled: boolean;
  connected: boolean;
  onOpen: (id: string) => void;
}) {
  useLanguage();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [projectId, setProjectId] = useState("");
  const search = useDebouncedSearch();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState("");
  const [caption, setCaption] = useState("");
  const [progress, setProgress] = useState<UploadProgress>();
  const [uploading, setUploading] = useState(false);
  const [uploadId, setUploadId] = useState("");
  const [canceling, setCanceling] = useState(false);
  const [error, setError] = useState("");
  const params = new URLSearchParams({ limit: "100", sort: "modified" });
  if (search.query) params.set("search", search.query);
  const projects = useQuery({
    queryKey: ["quick-capture-projects", credential.serverId, search.query],
    queryFn: () => requestJson<CompanionPage<ProjectSummary>>(credential, `/api/v1/projects?${params}`),
    enabled: enabled && !search.pending,
  });
  const visibleProjects = enabled && !search.pending && !projects.isError ? projects.data?.items ?? [] : [];
  const selectedProject = visibleProjects.find((project) => project.id === projectId);
  const loadingProjects = enabled && (search.pending || projects.isLoading);

  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const choose = (capture: boolean) => {
    if (!input.current) return;
    if (capture) input.current.setAttribute("capture", "environment");
    else input.current.removeAttribute("capture");
    input.current.click();
  };

  const upload = async () => {
    if (!file || !selectedProject || uploading) return;
    setUploading(true); setError(""); setProgress(undefined);
    const nextUploadId = crypto.randomUUID();
    setUploadId(nextUploadId);
    try {
      const documentation = await requestJson<ProjectDocumentation>(
        credential,
        `/api/v1/projects/${encodeURIComponent(projectId)}/documentation`,
      );
      await uploadProjectPhoto(
        credential,
        file,
        projectId,
        caption,
        documentation.revision,
        setProgress,
        nextUploadId,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["project", projectId] }),
        queryClient.invalidateQueries({ queryKey: ["documentation", projectId] }),
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["status"] }),
      ]);
      await notifyCompletion(t("Photo added"), t("Saved to {name}.", { name: selectedProject.displayName }));
      onOpen(projectId);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      if (message !== "Upload canceled") setError(localizedError(reason));
    } finally {
      setUploading(false);
      setUploadId("");
      setCanceling(false);
    }
  };
  const cancel = async () => {
    if (!uploadId || canceling) return;
    setCanceling(true);
    try {
      const canceled = await cancelUpload(uploadId);
      if (!canceled) {
        setError(t("The upload is still starting or has already finished. Try again if it remains active."));
        setCanceling(false);
      }
    }
    catch (reason) { setError(localizedError(reason)); setCanceling(false); }
  };

  const percent = progress?.totalBytes
    ? Math.round(progress.uploadedBytes / progress.totalBytes * 100)
    : 0;

  return <section className="quick-capture-card">
    {!enabled && <small className="upload-unavailable">{isDemoCredential(credential)
      ? t("The demo library is read-only.")
      : connected ? t("The server has disabled photo uploads for paired devices.") : t("Connect to your library to upload photos.")}</small>}
    <input
      ref={input}
      className="visually-hidden"
      type="file"
      accept="image/jpeg,image/png,image/webp"
      onChange={(event) => {
        setFile(event.target.files?.[0]);
        setProgress(undefined);
        setError("");
        event.target.value = "";
      }}
    />
    <div className="quick-capture-card__hero">
      {preview ? <img src={preview} alt={t("Selected workshop photo")} /> : <Camera />}
    </div>
    <div className="quick-capture-card__actions">
      <button disabled={!enabled || uploading} onClick={() => choose(true)}><Camera />{t("Take photo")}</button>
      <button disabled={!enabled || uploading} onClick={() => choose(false)}><FileImage />{t("Photo library")}</button>
    </div>
    <div className="upload-name">
      <label htmlFor="capture-project">{t("Project")}</label>
      <div className="capture-project-search">
        <Search />
        <input aria-label={t("Filter projects")} value={search.value} disabled={!enabled || uploading}
          placeholder={t("Filter projects")} onChange={(event) => {
            setProjectId("");
            search.change(event.target.value);
          }} />
      </div>
      <select id="capture-project" value={selectedProject?.id ?? ""} disabled={uploading || !visibleProjects.length}
        onChange={(event) => setProjectId(event.target.value)}>
        <option value="">{loadingProjects ? t("Loading projects…") : enabled && !projects.isError && !visibleProjects.length
          ? t("No matching projects") : t("Choose a project")}</option>
        {visibleProjects.map((project) => <option key={project.id} value={project.id}>{project.displayName} · {project.folderName}</option>)}
      </select>
      {enabled && projects.isError && !search.pending && <div role="alert" className="error-banner">
        {localizedError(projects.error)}
        <button className="text-button" disabled={projects.isFetching} onClick={() => void projects.refetch()}>{t("Try again")}</button>
      </div>}
    </div>
    {file && <label className="upload-name"><span>{t("Caption")}</span><input value={caption} maxLength={500} disabled={uploading} placeholder={t("What does this photo show?")} onChange={(event) => setCaption(event.target.value)} /></label>}
    {uploading && <div className="upload-status" role="status" aria-live="polite"><div><LoaderCircle className="spin" /><strong>{canceling ? t("Canceling upload") : t("Sending photo")}</strong><span>{percent}%</span></div><div className="upload-progress"><span style={{ width: `${percent}%` }} /></div><small>{t("Volum Desktop validates and stores the original.")}</small><button className="cancel-upload-button" disabled={canceling} onClick={() => void cancel()}><X />{canceling ? t("Canceling…") : t("Cancel upload")}</button></div>}
    {error && <div className="error-banner" role="alert"><CircleAlert />{error}</div>}
    <button className="button button--primary button--large" disabled={!selectedProject || !file || uploading} onClick={() => void upload()}>{uploading ? <LoaderCircle className="spin" /> : <Check />}{uploading ? `${t("Uploading")} ${percent}%` : t("Add photo to project")}</button>
    <p className="upload-privacy"><ShieldCheck />{t("Sent directly through your chosen network. No Volum cloud or relay.")}</p>
  </section>;
}
