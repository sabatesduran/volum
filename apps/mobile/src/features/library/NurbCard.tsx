import { useQuery } from "@tanstack/react-query";
import type { NurbItem } from "@volum/shared/nurb";
import { Boxes, ChevronRight, LoaderCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "../../lib/i18n";
import { fileFormat } from "../../lib/localProjects";
import { requestBlob } from "../../lib/transport";
import type { Credential, NurbFolder } from "../../types";
import { ProjectImage } from "../project/ProjectMedia";

type Project = NurbItem<NurbFolder>["nurb"];

// Nurb previews are optional, read-only and never part of offline downloads.
function Preview({ credential, project, index }: { credential: Credential; project: Project; index: number }) {
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!container.current || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        setVisible(true);
      }
    }, { rootMargin: "160px" });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  const model = "models" in project && project.models.find(item => item.assetId);
  const previewId = "models" in project ? undefined : project.parts[index]?.previewId;
  const { data: blob, isLoading } = useQuery({
    queryKey: ["nurb-preview", credential.serverId, previewId],
    queryFn: () => requestBlob(credential, `/api/v1/nurb/previews/${encodeURIComponent(previewId!)}`, "image/png"),
    enabled: visible && Boolean(previewId),
    staleTime: Infinity, gcTime: 0, retry: false,
  });
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  if (visible && model) return <ProjectImage credential={credential} projectId={model.id} revision={model.modifiedAt} />;
  return <div ref={container} className="project-image nurb-image">
    {url && blob ? <img src={url} alt="" onError={() => setUrl(undefined)} /> :
      <div className="project-image__fallback">{isLoading ? <LoaderCircle className="spin" /> : <Boxes size={32} />}</div>}
  </div>;
}

function Details({ credential, project, onOpen, onClose, first }: {
  credential: Credential; project: Project; onOpen: (id: string) => void; onClose: () => void; first: number;
}) {
  const [index, setIndex] = useState(first);
  return createPortal(<div className="sheet-scrim" role="presentation" onClick={onClose}>
    <section className="mobile-sheet mobile-sheet--tall nurb-sheet" role="dialog" aria-modal="true" aria-labelledby="nurb-title" onClick={event => event.stopPropagation()}>
      <header><div><div className="eyebrow">{t("Nurb · Read-only")}</div><h2 id="nurb-title">{project.name}</h2></div>
        <button className="round-button" data-mobile-back aria-label={t("Close")} onClick={onClose}><X /></button>
      </header>
      <Preview key={index} credential={credential} project={project} index={index} />
      <div className="nurb-parts">
        {project.parts.map((part, i) => typeof part === "string" ? <span key={i}>{part}</span> :
          <button key={i} aria-pressed={i === index} onClick={() => setIndex(i)}>{part.name}</button>)}
      </div>
      {!project.parts.length && <p>{t("No parts have been added yet.")}</p>}
      {"models" in project && (project.models.length ? <>
        <h3>{t("Exports in Volum")}</h3>
        {project.models.map(model => <button className="nurb-export" key={model.id} onClick={() => onOpen(model.id)}>
          <span>{model.name}</span><small>{fileFormat(model.extension)?.toUpperCase()}</small><ChevronRight size={17} />
        </button>)}
      </> : <p>{t("No indexed exports yet.")}</p>)}
    </section>
  </div>, document.body);
}

export function NurbCard({ credential, project, onOpen }: { credential: Credential; project: Project; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const first = "models" in project ? 0 : Math.max(0, project.parts.findIndex(part => part.previewId));
  const count = project.parts.length;
  return <>
    <button className="project-card" onClick={() => setOpen(true)}>
      <Preview credential={credential} project={project} index={first} />
      <div className="project-card__copy"><strong>{project.name}</strong><span>{count} {t(count === 1 ? "part" : "parts")}</span></div>
      <span className="project-card__format">Nurb</span>
    </button>
    {open && <Details credential={credential} project={project} first={first} onOpen={onOpen} onClose={() => setOpen(false)} />}
  </>;
}
