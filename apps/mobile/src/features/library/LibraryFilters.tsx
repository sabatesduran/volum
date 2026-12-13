import { NURB_TAG } from "@volum/shared/nurb";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { t } from "../../lib/i18n";
import { fileFormat } from "../../lib/localProjects";
import type { Collection, FolderSummary, ModelQuery, SavedSearch, Tag } from "../../types";

export type Filters = ModelQuery & { savedSearchId?: string };

export function projectParams(query: ModelQuery) {
  const params = new URLSearchParams({ limit: "48", sort: query.sort ?? "modified" });
  for (const key of ["favorite", "recent", "collectionId", "folderId", "search", "format", "availability",
    "tagId", "dateField", "dateFrom", "dateTo"] as const) {
    if (query[key] && !(key === "tagId" && query.tagId === NURB_TAG)) params.set(key, String(query[key]));
  }
  return params;
}

export function acceptsNurb(query: ModelQuery) {
  return !query.folderId && !query.collectionId && !query.favorite && !query.recent;
}

// Switching scope removes the previous preset, including its dates and search.
// Keep independently selected filters when switching between ordinary views.
export function changeScope(current: Filters, scope: Filters): Filters {
  const { search, format, availability, tagId, sort } = current;
  const base = current.savedSearchId ? {} : {
    search, format, availability, tagId: tagId === NURB_TAG ? undefined : tagId,
    sort: current.recent && sort === "opened" ? undefined : sort,
  };
  return { ...base, ...scope };
}

function sorts() {
  return { modified: t("Recently modified"), added: t("Recently added"), opened: t("Last opened"), name: t("Name A–Z") };
}

function dateLabel({ dateField, dateFrom, dateTo }: Filters) {
  if (!dateFrom && !dateTo) return "";
  return `${dateField === "added" ? t("Added") : t("Modified")} · ${dateFrom || "…"} – ${dateTo || "…"}`;
}

interface Options {
  folders: FolderSummary[];
  collections: Collection[];
  savedSearches: SavedSearch[];
  tags: Tag[];
  favorites: boolean;
}

export function activeFilters(filters: Filters, options: Options) {
  const labels: Array<{ label: string; clear: Filters }> = [];
  const { folderId, collectionId, savedSearchId, favorite, recent, format, availability, tagId, dateFrom, dateTo, sort } = filters;
  const add = (label: string, clear: Filters) => labels.push({ label, clear });
  if (savedSearchId) add(options.savedSearches.find(s => s.id === savedSearchId)?.name ?? t("Saved search"), {});
  if (folderId) add(options.folders.find(f => f.id === folderId)?.name ?? t("Folder"), { ...filters, folderId: undefined });
  if (collectionId) add(options.collections.find(c => c.id === collectionId)?.name ?? t("Collection"), { ...filters, collectionId: undefined });
  if (recent) add(t("Recent"), { ...filters, recent: false, sort: sort === "opened" ? undefined : sort });
  if (favorite && !options.favorites) add(t("Favorites"), { ...filters, favorite: false });
  if (format) add(format.toUpperCase(), { ...filters, format: undefined });
  if (availability) add(availability === "available" ? t("Available") : t("Missing"), { ...filters, availability: undefined });
  if (tagId) add(tagId === NURB_TAG ? "Nurb" : options.tags.find(tag => tag.id === tagId)?.name ?? t("Tag"), { ...filters, tagId: undefined });
  if (dateFrom || dateTo) add(dateLabel(filters), { ...filters, dateField: undefined, dateFrom: undefined, dateTo: undefined });
  if (sort && sort !== "modified" && !(recent && sort === "opened")) add(sorts()[sort], { ...filters, sort: "modified" });
  return labels;
}

export function LibraryFilters({ value, options, nurb, offline, onClose, onApply }: {
  value: Filters;
  options: Options;
  nurb: boolean;
  offline: boolean;
  onClose: () => void;
  onApply: (next: Filters) => void;
}) {
  const [draft, setDraft] = useState(value);
  const { collections, folders, savedSearches, tags, favorites } = options;
  const patch = (change: Filters) => setDraft({ ...draft, ...change });
  const scope = (change: Filters) => setDraft(changeScope(draft, change));
  const selectPreset = (id: string) => {
    const saved = savedSearches.find(item => item.id === id);
    if (!saved) return setDraft({});
    const query = saved.query;
    setDraft({ ...query, savedSearchId: id, format: fileFormat(query.format),
      tagId: query.tagId === NURB_TAG && (!nurb || favorites || !acceptsNurb(query)) ? undefined : query.tagId });
  };
  const presetSummary = [
    draft.search, draft.recent && t("Recent"), draft.favorite && !favorites && t("Favorites"),
    dateLabel(draft),
  ].filter(Boolean).join(" · ");
  return <div className="sheet-scrim" role="presentation" onClick={onClose}>
    <section className="mobile-sheet mobile-sheet--tall filter-sheet" role="dialog" aria-modal="true" aria-labelledby="filters-title" onClick={event => event.stopPropagation()}>
      <header>
        <div><div className="eyebrow">{t("BROWSE")}</div><h2 id="filters-title">{t("Filter & sort")}</h2></div>
        <button className="round-button" data-mobile-back aria-label={t("Close filters")} onClick={onClose}><X /></button>
      </header>
      <div className="sheet-field-grid">
        {savedSearches.length > 0 && <label className="sheet-field sheet-field--wide"><span>{t("Saved search")}</span>
          <select value={draft.savedSearchId ?? ""} onChange={event => selectPreset(event.target.value)}>
            <option value="">{t("None")}</option>
            {savedSearches.map(saved => <option key={saved.id} value={saved.id}>{saved.name}</option>)}
          </select>
        </label>}
        {draft.savedSearchId && presetSummary && <div className="sheet-field--wide filter-preset">{presetSummary}</div>}
        {!favorites && !offline && <label className="sheet-field sheet-field--wide"><span>{t("Library view")}</span>
          <select value={draft.recent ? "recent" : draft.collectionId ?? ""} onChange={event => {
            const id = event.target.value;
            scope(id === "recent" ? { recent: true, sort: "opened" } : { collectionId: id || undefined });
          }}>
            <option value="">{t("All projects")}</option>
            <option value="recent">{t("Recent")}</option>
            {collections.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>}
        {(folders.length > 0 || draft.folderId) && <label className="sheet-field sheet-field--wide"><span>{t("Folder")}</span>
          <select value={draft.folderId ?? ""} onChange={event => scope({ folderId: event.target.value || undefined })}>
            <option value="">{t("All folders")}</option>
            {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.relativePath || folder.name}</option>)}
          </select>
        </label>}
        <label className="sheet-field"><span>{t("Format")}</span>
          <select value={draft.format ?? ""} onChange={event => patch({ format: event.target.value || undefined })}>
            <option value="">{t("All")}</option>
            {["3mf", "stl", "obj", "step"].map(format => <option key={format} value={format}>{format.toUpperCase()}</option>)}
          </select>
        </label>
        <label className="sheet-field"><span>{t("Host file")}</span>
          <select value={draft.availability ?? ""} onChange={event => patch({ availability: event.target.value || undefined })}>
            <option value="">{t("Any")}</option>
            <option value="available">{t("Available")}</option>
            <option value="offline">{t("Missing")}</option>
          </select>
        </label>
        <label className="sheet-field sheet-field--wide"><span>{t("Tag")}</span>
          <select value={draft.tagId ?? ""} onChange={event => patch({ tagId: event.target.value || undefined })}>
            <option value="">{t("All tags")}</option>
            {nurb && !favorites && acceptsNurb(draft) && <option value={NURB_TAG}>Nurb</option>}
            {tags.map(tag => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
          </select>
        </label>
        <label className="sheet-field sheet-field--wide"><span>{t("Sort")}</span>
          <select value={draft.sort ?? "modified"} onChange={event => patch({ sort: event.target.value as Filters["sort"] })}>
            {Object.entries(sorts()).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className="filter-sheet__actions">
        <button className="button button--quiet" onClick={() => setDraft(draft.savedSearchId ? {} : { search: value.search })}>{t("Clear")}</button>
        <button className="button button--primary" onClick={() => onApply(draft)}><Check />{t("Show projects")}</button>
      </div>
    </section>
  </div>;
}
