import { Check, Save, X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppStore } from "../app/store";
import { api } from "../lib/tauri/api";
import { t } from "../lib/i18n";
import { NURB_TAG } from "../features/nurb/library";
import { useNurb } from "../features/nurb/NurbProvider";
import { DatePicker } from "./DatePicker";
import { useShallow } from "zustand/react/shallow";

const formats = ["", "stl", "3mf", "obj", "step"];

export function FilterPanel({ onClose }: { onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const header = panel?.closest(".view-header");
    if (!panel || !header || typeof ResizeObserver === "undefined") return;
    // The controls can wrap below long titles and folder paths.
    const fitPanel = () => {
      panel.style.maxHeight = `calc(100vh - ${panel.getBoundingClientRect().top + 16}px)`;
    };
    fitPanel();
    const observer = new ResizeObserver(fitPanel);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  const { data: savedTags = [] } = useQuery({ queryKey: ["tags"], queryFn: api.tags });
  const nurb = useNurb();
  const onLibrary = useAppStore(state => state.view === "library" || state.view === "saved");
  const queryClient = useQueryClient();
  const { search, modelSort, formatFilter, setFormatFilter, availabilityFilter, setAvailabilityFilter, tagFilter: activeTag, setTagFilter, dateField, setDateField, dateFrom, dateTo, setDateRange, clearFilters } = useAppStore(useShallow((state) => ({ search: state.search, modelSort: state.modelSort, formatFilter: state.formatFilter, setFormatFilter: state.setFormatFilter, availabilityFilter: state.availabilityFilter, setAvailabilityFilter: state.setAvailabilityFilter, tagFilter: state.tagFilter, setTagFilter: state.setTagFilter, dateField: state.dateField, setDateField: state.setDateField, dateFrom: state.dateFrom, dateTo: state.dateTo, setDateRange: state.setDateRange, clearFilters: state.clearFilters })));
  const tagFilter = !onLibrary && activeTag === NURB_TAG ? "" : activeTag;
  const tags = onLibrary && (nurb.items.length || tagFilter === NURB_TAG)
    ? [{ id: NURB_TAG, name: "Nurb", modelCount: nurb.items.length }, ...savedTags]
    : savedTags;
  const hasFilters = Boolean(search || formatFilter || availabilityFilter || tagFilter || dateFrom || dateTo);
  const saveSearch = async () => {
    const name = window.prompt(t("Name this search"));
    if (!name?.trim()) return;
    await api.saveSavedSearch({ name: name.trim(), query: { search: search || undefined, format: formatFilter || undefined, availability: availabilityFilter || undefined, tagId: tagFilter || undefined, dateField: dateFrom || dateTo ? dateField : undefined, dateFrom: dateFrom || undefined, dateTo: dateTo || undefined, sort: modelSort } });
    await queryClient.invalidateQueries({ queryKey: ["saved-searches"] });
  };
  return (
    <div className="filter-panel" ref={panelRef} role="group" aria-label={t("Quick filters")}>
      <div className="filter-panel__heading"><strong>{t("Quick filters")}</strong><button className="icon-button icon-button--tiny" onClick={onClose} aria-label={t("Close")}><X size={15} /></button></div>
      <fieldset><legend>{t("Format")}</legend><div className="filter-options">{formats.map((format) => <button key={format || "all"} className={formatFilter === format ? "is-active" : ""} onClick={() => setFormatFilter(format)}>{formatFilter === format && <Check size={12} />}{format ? format.toUpperCase() : t("All formats")}</button>)}</div></fieldset>
      <fieldset><legend>{t("Availability")}</legend><div className="filter-options">{([['', "Everything"], ["available", "Available"], ["offline", "Offline"]] as const).map(([value, label]) => <button key={label} className={availabilityFilter === value ? "is-active" : ""} onClick={() => setAvailabilityFilter(value)}>{availabilityFilter === value && <Check size={12} />}{t(label)}</button>)}</div></fieldset>
      {tags.length > 0 && <fieldset><legend>{t("Tag")}</legend><label className="filter-select"><select value={tagFilter} onChange={(event) => setTagFilter(event.target.value)}><option value="">{t("All tags")}</option>{tags.map((tag) => <option value={tag.id} key={tag.id}>{tag.name} ({tag.modelCount})</option>)}</select></label></fieldset>}
      <fieldset><legend>{t("Date")}</legend><div className="segmented filter-date-field"><button className={dateField === "modified" ? "is-active" : ""} onClick={() => setDateField("modified")}>{t("Modified")}</button><button className={dateField === "added" ? "is-active" : ""} onClick={() => setDateField("added")}>{t("Added")}</button></div><div className="filter-date-range"><DatePicker label={t("From")} value={dateFrom} max={dateTo || undefined} onChange={(value) => setDateRange(value, dateTo)} /><DatePicker label={t("To")} value={dateTo} min={dateFrom || undefined} onChange={(value) => setDateRange(dateFrom, value)} /></div></fieldset>
      {hasFilters && <><button className="button button--secondary button--full" onClick={() => void saveSearch()}><Save size={14} /> {t("Save search")}</button><button className="button button--quiet button--full" onClick={clearFilters}>{t("Clear filters")}</button></>}
    </div>
  );
}
