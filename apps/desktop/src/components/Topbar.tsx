import { PackageOpen, PanelLeft, Plus, Search, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../app/store";
import { t } from "../lib/i18n";
import { backendMode } from "../lib/tauri/api";

interface TopbarProps {
  onNewProject: () => void;
  onProjectImport: () => void;
}

export function Topbar({ onNewProject, onProjectImport }: TopbarProps) {
  const { search, setSearch, toggleSidebar } = useAppStore(useShallow((state) => ({ search: state.search, setSearch: state.setSearch, toggleSidebar: state.toggleSidebar })));
  const remote = backendMode() === "remote";
  return (
    <header className="topbar">
      <button className="icon-button topbar__sidebar" onClick={toggleSidebar} aria-label={t("Toggle sidebar")}><PanelLeft size={18} /></button>
      <div className="search-field">
        <Search size={17} aria-hidden="true" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("Search projects, folders, collections…")}
          aria-label={t("Search library")}
        />
        {search && <button onClick={() => setSearch("")} aria-label={t("Clear search")}><X size={15} /></button>}
        <kbd>⌘ K</kbd>
      </div>
      {!remote && (
        <button className="button button--quiet topbar__import" onClick={onProjectImport} aria-label={t("Import project")} title={t("Import project")}>
          <PackageOpen size={16} /><span>{t("Import project")}</span>
        </button>
      )}
      <button className="button button--primary topbar__new-project" aria-label={t("New project")} title={t("New project")} onClick={onNewProject}>
        <Plus size={16} /><span>{t("New project")}</span>
      </button>
    </header>
  );
}
