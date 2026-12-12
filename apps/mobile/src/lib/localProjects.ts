import type { ProjectDetail } from "../types";

// Saved snapshots and the demo use the same filter parameters as the library API.
type LocalProject = Omit<ProjectDetail, "assets" | "estimate"> & Partial<Pick<ProjectDetail, "assets">>;

export function filterLocalProjects<T extends LocalProject>(projects: T[], params: URLSearchParams) {
  const needle = params.get("search")?.trim().toLocaleLowerCase();
  const folder = params.get("folderId");
  const collection = params.get("collectionId");
  const tag = params.get("tagId");
  const format = params.get("format")?.toLowerCase();
  const availability = params.get("availability");
  const from = params.get("dateFrom");
  const to = params.get("dateTo");
  const sort = params.get("sort");
  return projects.filter((project) => {
    if (params.get("favorite") === "true" && !project.favorite) return false;
    if (params.get("recent") === "true" && !project.lastOpenedAt) return false;
    if (folder && project.folderId !== folder) return false;
    if (collection && !project.collectionIds.includes(collection)) return false;
    if (tag && !project.tags.some((item) => item.id === tag)) return false;
    if (format && project.primaryExtension.toLowerCase() !== format &&
        !project.assets?.some((asset) => asset.extension.toLowerCase() === format)) return false;
    if (availability === "available" && project.missing) return false;
    if (availability === "offline" && !project.missing) return false;
    const day = (params.get("dateField") === "added" ? project.addedAt : project.modifiedAt).slice(0, 10);
    if ((from && day < from) || (to && day > to)) return false;
    return !needle || [project.displayName, project.folderName, project.notes,
      ...(project.assets?.map((asset) => asset.filename) ?? []), ...project.tags.map((item) => item.name)]
      .some((value) => value.toLocaleLowerCase().includes(needle));
  }).sort((left, right) => {
    if (sort === "name") return left.displayName.localeCompare(right.displayName);
    if (sort === "added") return right.addedAt.localeCompare(left.addedAt);
    if (sort === "opened") return (right.lastOpenedAt ?? "").localeCompare(left.lastOpenedAt ?? "");
    return right.modifiedAt.localeCompare(left.modifiedAt);
  });
}
