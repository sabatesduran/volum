import { projectOrder } from "@volum/shared/nurb";
import type { FolderSummary, ProjectDetail } from "../types";

// Saved snapshots and the demo use the same filter parameters as the library API.
type LocalProject = Omit<ProjectDetail, "assets" | "estimate"> & Partial<Pick<ProjectDetail, "assets">> & {
  fileIndex?: Array<{ filename: string; extension: string }>;
};

export function fileFormat(extension?: string) {
  const lower = extension?.toLowerCase();
  return lower === "stp" ? "step" : lower;
}

function words(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function filterLocalProjects<T extends LocalProject>(
  projects: T[], params: URLSearchParams, folders: FolderSummary[] = [],
) {
  const terms = words(params.get("search") ?? "");
  const folder = params.get("folderId");
  const parents = new Map(folders.map(item => [item.id, item.parentId]));
  const inFolder = (id: string) => {
    const seen = new Set<string>();
    for (let current: string | undefined = id; current && !seen.has(current); current = parents.get(current)) {
      if (current === folder) return true;
      seen.add(current);
    }
    return false;
  };
  const collection = params.get("collectionId");
  const tag = params.get("tagId");
  const format = fileFormat(params.get("format") ?? "");
  const availability = params.get("availability");
  const from = params.get("dateFrom");
  const to = params.get("dateTo");
  return projects.filter((project) => {
    if (params.get("favorite") === "true" && !project.favorite) return false;
    if (params.get("recent") === "true" && !project.lastOpenedAt) return false;
    if (folder && !inFolder(project.folderId)) return false;
    if (collection && !project.collectionIds.includes(collection)) return false;
    if (tag && !project.tags.some((item) => item.id === tag)) return false;
    const files = project.assets ?? project.fileIndex ?? [];
    if (format && fileFormat(project.primaryExtension) !== format &&
        !files.some((asset) => fileFormat(asset.extension) === format)) return false;
    if (availability === "available" && project.missing) return false;
    if (availability === "offline" && !project.missing) return false;
    const day = (params.get("dateField") === "added" ? project.addedAt : project.modifiedAt).slice(0, 10);
    if ((from && day < from) || (to && (!day || day > to))) return false;
    if (!terms.length) return true;
    const tokens = words([project.displayName, project.relativeFolder, project.folderName, project.notes,
      project.primaryExtension, ...files.map(asset => asset.filename), ...project.tags.map(item => item.name)].join(" "));
    return terms.every(term => tokens.some(token => token.startsWith(term)));
  }).sort(projectOrder(params.get("sort") ?? undefined));
}
