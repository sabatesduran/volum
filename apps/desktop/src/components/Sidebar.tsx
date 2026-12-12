import {
  ChevronLeft, ChevronRight, Clock3, Copy, FolderTree, Heart, LayoutGrid, LibraryBig, Plus, Settings2,
  Wrench, Gift, Sparkles, Box, Search, Trash2, type LucideIcon
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/tauri/api";
import { useAppStore } from "../app/store";
import { Brand } from "./Brand";
import type { ViewId } from "../types";
import { t } from "../lib/i18n";
import { useShallow } from "zustand/react/shallow";

const mainItems: Array<[ViewId, string, LucideIcon]> = [
  ["library", "Library", LibraryBig],
  ["recent", "Recent", Clock3],
  ["favorites", "Favorites", Heart],
  ["duplicates", "Duplicates", Copy]
];

const symbols: Record<string, LucideIcon> = { wrench: Wrench, gift: Gift, sparkles: Sparkles, box: Box };

export function Sidebar({ onNewCollection }: { onNewCollection: () => void }) {
  const { view, selectView, selectCollection, selectSavedSearch, selectedCollectionId, selectedSavedSearchId, sidebarCollapsed, toggleSidebar } = useAppStore(useShallow((state) => ({
    view: state.view,
    selectView: state.selectView,
    selectCollection: state.selectCollection,
    selectSavedSearch: state.selectSavedSearch,
    selectedCollectionId: state.selectedCollectionId,
    selectedSavedSearchId: state.selectedSavedSearchId,
    sidebarCollapsed: state.sidebarCollapsed,
    toggleSidebar: state.toggleSidebar
  })));
  const toggleLabel = sidebarCollapsed ? t("Expand sidebar") : t("Collapse sidebar");
  const queryClient = useQueryClient();
  const { data: collections = [] } = useQuery({ queryKey: ["collections"], queryFn: api.collections });
  const { data: duplicateStats } = useQuery({ queryKey: ["duplicate-stats"], queryFn: api.duplicateStats });
  const { data: savedSearches = [] } = useQuery({ queryKey: ["saved-searches"], queryFn: api.savedSearches });
  const item = (id: ViewId, label: string, Icon: LucideIcon, count?: number) => (
    <button
      className={`sidebar__item ${view === id && !selectedCollectionId ? "is-active" : ""}`}
      onClick={() => selectView(id)} title={t(label)}
    >
      <Icon size={18} strokeWidth={1.8} />
      {!sidebarCollapsed && <span>{t(label)}</span>}
      {!sidebarCollapsed && count != null && <span className="sidebar__count">{count}</span>}
    </button>
  );

  return (
    <aside className={`sidebar ${sidebarCollapsed ? "sidebar--collapsed" : ""}`}>
      <div className="sidebar__brand"><Brand compact={sidebarCollapsed} /></div>
      <button
        type="button"
        className="sidebar__toggle"
        onClick={toggleSidebar}
        aria-label={toggleLabel}
        title={toggleLabel}
        aria-expanded={!sidebarCollapsed}
        aria-controls="sidebar-nav"
      >
        {sidebarCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
      </button>
      <nav id="sidebar-nav" className="sidebar__nav" aria-label={t("Main navigation")}>
        <div className="sidebar__group">
          {mainItems.map(([id, label, Icon]) => <div key={id}>{item(id, label, Icon, id === "duplicates" ? duplicateStats?.groups : undefined)}</div>)}
        </div>
        <div className="sidebar__group">
          {item("folders", "Folders", FolderTree)}
          {item("collections", "Collections", LayoutGrid)}
        </div>
        {!sidebarCollapsed && collections.length > 0 && (
          <div className="sidebar__collections">
            <div className="sidebar__section-label">
              <span>{t("Your collections")}</span>
              <button className="icon-button icon-button--tiny" onClick={onNewCollection} aria-label={t("New collection")}><Plus size={15} /></button>
            </div>
            {collections.slice(0, 5).map((collection) => {
              const Icon = symbols[collection.symbol] ?? Box;
              return (
                <button
                  key={collection.id}
                  className={`sidebar__item sidebar__item--collection ${selectedCollectionId === collection.id ? "is-active" : ""}`}
                  onClick={() => selectCollection(collection.id)}
                  onDragOver={(event) => { if (!collection.smart && event.dataTransfer.types.includes("application/x-volum-models")) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; } }}
                  onDrop={collection.smart ? undefined : async (event) => { event.preventDefault(); try { const ids = JSON.parse(event.dataTransfer.getData("application/x-volum-models")) as string[]; await api.addToCollection(collection.id, ids); await queryClient.invalidateQueries({ queryKey: ["collections"] }); useAppStore.getState().clearModelSelection(); } catch { /* Ignore unrelated drags. */ } }}
                >
                  <span className="collection-dot" style={{ color: collection.color }}><Icon size={15} /></span>
                  <span>{collection.name}</span><span className="sidebar__count">{collection.modelCount}</span>
                </button>
              );
            })}
          </div>
        )}
        {!sidebarCollapsed && savedSearches.length > 0 && (
          <div className="sidebar__collections">
            <div className="sidebar__section-label"><span>{t("Saved searches")}</span></div>
            {savedSearches.slice(0, 5).map((search) => (
              <button key={search.id} className={`sidebar__item sidebar__item--collection ${selectedSavedSearchId === search.id ? "is-active" : ""}`} onClick={() => selectSavedSearch(search.id, search.query)}>
                <span className="collection-dot"><Search size={15} /></span><span>{search.name}</span>
              </button>
            ))}
          </div>
        )}
      </nav>
      <div className="sidebar__bottom">{item("trash", "Trash", Trash2)}{item("settings", "Settings", Settings2)}</div>
    </aside>
  );
}
