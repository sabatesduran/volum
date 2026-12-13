type Summary = {
  id: string;
  displayName: string;
  addedAt: string;
  modifiedAt: string;
  lastOpenedAt?: string;
};

type Query = {
  search?: string;
  format?: string;
  availability?: string;
  dateField?: string;
  dateFrom?: string;
  dateTo?: string;
  tagId?: string;
  sort?: string;
};

type Project = {
  id: string;
  name: string;
  addedAt: string;
  modifiedAt: string;
  parts: Array<{ name: string; previewId?: string | null }>;
};

type Folder = {
  name: string;
  parts: string[];
  models: Array<{ id: string; name: string; extension?: string | null; modifiedAt?: string | null }>;
};

export function projectOrder(sort?: string) {
  return (a: Summary, b: Summary) => {
    const byName = () => a.displayName.localeCompare(b.displayName) || a.id.localeCompare(b.id);
    if (sort === "name") return byName();
    if (sort === "opened") {
      const opened = (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? "");
      if (opened) return opened;
    }
    const field = sort === "added" ? "addedAt" : "modifiedAt";
    return b[field].localeCompare(a[field]) || byName();
  };
}

// A derived tag. Never persist it in Nurb or overwrite the user's own tags.
export const NURB_TAG = "auto:nurb";
export type NurbItem<F extends Folder = Folder> = Summary & { nurb: Project | F };

export function nurbItems<F extends Folder>(
  projects: Project[], folders: F[], folderKey: (folder: F) => string
): NurbItem<F>[] {
  return [
    ...projects.map(project => ({
      id: `nurb-db:${project.id}`, displayName: project.name, addedAt: project.addedAt,
      modifiedAt: project.modifiedAt, nurb: project
    })),
    ...folders.map(folder => {
      const dates = folder.models.map(model => model.modifiedAt ?? "").filter(Boolean).sort();
      return {
        id: `nurb-folder:${folderKey(folder)}`, displayName: folder.name, addedAt: dates[0] ?? "",
        modifiedAt: dates.at(-1) ?? "", nurb: folder
      };
    })
  ];
}

function matches(item: NurbItem, query: Query) {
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
export function libraryItems<M extends Summary, F extends Folder>(
  models: M[], total: number, view: string, query: Query,
  items: NurbItem<F>[], byModel: ReadonlyMap<string, F>
): { models: (M | NurbItem<F>)[]; total: number } {
  const nurbOnly = query.tagId === NURB_TAG;
  if ((view !== "library" && view !== "saved") || (query.tagId && !nurbOnly) || (!items.length && !nurbOnly)) {
    return { models, total };
  }
  const visible = new Set(models.map(model => model.id));
  const projects = items.filter(item => matches(item, query) ||
    (!nurbOnly && "models" in item.nurb && item.nurb.models.some(model => visible.has(model.id))));
  const ordinary = nurbOnly ? [] : models.filter(model => !byModel.has(model.id));
  const combined = [...ordinary, ...projects];
  combined.sort(projectOrder(query.sort));
  const filtered = query.search || query.format || query.dateFrom || query.dateTo || query.availability;
  const grouped = filtered ? models.length - ordinary.length : byModel.size;
  return { models: combined, total: nurbOnly ? projects.length : Math.max(ordinary.length, total - grouped) + projects.length };
}
