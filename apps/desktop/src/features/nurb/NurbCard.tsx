import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Boxes, FolderCode } from "lucide-react";
import { useAppStore } from "../../app/store";
import { ModelThumbnail } from "../../components/ModelThumbnail";
import { Dialog } from "../../components/Dialog";
import { api } from "../../lib/tauri/api";
import { cachedObjectUrl } from "../../lib/mediaCache";
import { plural, t } from "../../lib/i18n";
import type { NurbFolder, NurbProject } from "../../types";
import "./nurb.css";

function Preview({ id }: { id?: string | null }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    setUrl(undefined);
    if (!id || !ref.current) return;
    let active = true;
    const load = () => {
      void cachedObjectUrl(`nurb:${id}`, "image/png", () => api.nurbPreview(id))
        .then(src => { if (active) setUrl(src); })
        .catch(() => { /* The revision may have changed since discovery. */ });
    };
    if (typeof IntersectionObserver === "undefined") {
      load();
      return () => { active = false; };
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        load();
      }
    });
    observer.observe(ref.current);
    return () => { active = false; observer.disconnect(); };
  }, [id]);
  return <span className="nurb-preview" ref={ref}>{url ? <img alt="" src={url} /> : <Boxes size={30} />}</span>;
}

function FolderPreview({ folder }: { folder: NurbFolder }) {
  const model = folder.models.find(item => item.assetId);
  return (
    <div className="nurb-preview">
      {model?.assetId && model.extension ?
        <ModelThumbnail modelId={model.id} assetId={model.assetId} extension={model.extension} revision={model.modifiedAt ?? ""} missing={false} /> :
        <FolderCode size={30} />}
    </div>
  );
}

const partCount = (n: number) => plural(n, "{count} model", "{count} models");

function ProjectDialog({ project, onClose }: { project: NurbProject | NurbFolder; onClose: () => void }) {
  const selectModel = useAppStore(state => state.selectModel);
  const folder = "path" in project;
  const [partIndex, setPartIndex] = useState(() => folder ? 0 : Math.max(0, project.parts.findIndex(part => part.previewId)));
  return (
    <Dialog title={project.name} subtitle={folder ? project.path : t("Nurb library · Read-only")} size="medium" onClose={onClose}>
      <span className="nurb-badge">Nurb</span>
      {!folder && <Preview id={project.parts[partIndex]?.previewId} />}
      <h3 className="nurb-caption">{partCount(project.parts.length)}</h3>
      <div className="nurb-parts">
        {folder ? project.parts.map(part => <span key={part}>{part}.py</span>) :
          project.parts.map((part, i) => <button key={i} aria-pressed={i === partIndex} onClick={() => setPartIndex(i)}>{part.name}</button>)}
      </div>
      {folder && (project.models.length ? <>
        <h3 className="nurb-caption">{t("Exports in Volum")}</h3>
        {project.models.map(model => <button key={model.id} className="nurb-export" onClick={() => selectModel(model.id)}>
          {model.name}<ArrowRight size={14} />
        </button>)}
      </> : <p className="quiet-copy">{t("No indexed exports yet. Export a model to the build folder to see it in Volum.")}</p>)}
    </Dialog>
  );
}

export function NurbCard({ project }: { project: NurbFolder | NurbProject }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="model-card nurb-card" aria-label={`${project.name} · Nurb · ${partCount(project.parts.length)}`} onClick={() => setOpen(true)}>
        <div className="model-card__preview">
          {"path" in project ? <FolderPreview folder={project} /> :
            <Preview id={project.parts.find(part => part.previewId)?.previewId} />}
        </div>
        <div className="model-card__copy">
          <h3>{project.name}</h3>
          <p><span className="nurb-badge">Nurb</span> {partCount(project.parts.length)}</p>
        </div>
      </button>
      {open && createPortal(<ProjectDialog project={project} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
