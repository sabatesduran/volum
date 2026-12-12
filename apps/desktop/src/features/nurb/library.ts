import type { ModelQuery, ModelSummary, NurbFolder, NurbProject, ViewId } from "../../types";

// A derived tag. Never persist it in Nurb or overwrite the user's own tags.
export const NURB_TAG = "auto:nurb";
export type NurbItem = {
  id: string;
  displayName: string;
  addedAt: string;
  modifiedAt: string;
  lastOpenedAt?: string;
  nurb: NurbProject | NurbFolder;
};

export function nurbItems(projects: NurbProject[], folders: NurbFolder[]): NurbItem[] {
  return [
    ...projects.map(project => ({
      id: `nurb-db:${project.id}`, displayName: project.name, addedAt: project.addedAt,
      modifiedAt: project.modifiedAt, nurb: project
    })),
    ...folders.map(folder => {
      const dates = folder.models.map(model => model.modifiedAt ?? "").filter(Boolean).sort();
      return {
        id: `nurb-folder:${folder.path}`, displayName: folder.name, addedAt: dates[0] ?? "",
        modifiedAt: dates.at(-1) ?? "", nurb: folder
      };
    })
  ];
}

function matches(item: NurbItem, query: ModelQuery) {
  const project = item.nurb;
  if (query.availability === "offline") return false;
  const day = (query.dateField === "added" ? item.addedAt : item.modifiedAt).slice(0, 10);
  if ((query.dateFrom && day < query.dateFrom) || (query.dateTo && (!day || day > query.dateTo))) return false;
  if (query.format && !("models" in project && project.models.some(model =>
    (model.extension === "stp" ? "step" : model.extension) === query.format))) return false;
  if (!query.search) return true;
  const terms = ["Nurb", project.name, ...project.parts.map(part => typeof part === "string" ? part : part.name)];
  if ("models" in project) terms.push(...project.models.map(model => model.name));
  const text = terms.join(" ").toLocaleLowerCase();
  return query.search.trim().toLocaleLowerCase().split(/\s+/).every(word => text.includes(word));
}

// Fold exports into their source card without merging, deleting, or reassigning
// a single Volum asset. Scoped views retain the original projects and actions.
export function libraryItems(
  models: ModelSummary[], total: number, view: ViewId, query: ModelQuery,
  items: NurbItem[], byModel: Map<string, NurbFolder>
): { models: (ModelSummary | NurbItem)[]; total: number } {
  const nurbOnly = query.tagId === NURB_TAG;
  if ((view !== "library" && view !== "saved") || (query.tagId && !nurbOnly) || (!items.length && !nurbOnly)) {
    return { models, total };
  }
  const visible = new Set(models.map(model => model.id));
  const projects = items.filter(item => matches(item, query) ||
    (!nurbOnly && "models" in item.nurb && item.nurb.models.some(model => visible.has(model.id))));
  const ordinary = nurbOnly ? [] : models.filter(model => !byModel.has(model.id));
  const combined = [...ordinary, ...projects];
  combined.sort((a, b) => {
    const byName = () => a.displayName.localeCompare(b.displayName) || a.id.localeCompare(b.id);
    if (query.sort === "name") return byName();
    if (query.sort === "opened") {
      const opened = (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? "");
      if (opened) return opened;
    }
    const field = query.sort === "added" ? "addedAt" : "modifiedAt";
    return b[field].localeCompare(a[field]) || byName();
  });
  const filtered = query.search || query.format || query.dateFrom || query.dateTo || query.availability;
  const grouped = filtered ? models.length - ordinary.length : byModel.size;
  return { models: combined, total: nurbOnly ? projects.length : Math.max(ordinary.length, total - grouped) + projects.length };
}
