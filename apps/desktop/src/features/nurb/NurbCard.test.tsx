/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "../../app/store";
import { Sidebar } from "../../components/Sidebar";
import { FilterPanel } from "../../components/FilterPanel";
import { api } from "../../lib/tauri/api";
import { NurbProvider, useNurb } from "./NurbProvider";
import { NurbCard } from "./NurbCard";
import { libraryItems, nurbItems, NURB_TAG } from "./library";
import type { ModelSummary, NurbProject, NurbSources } from "../../types";

const folder = {
  path: "/Workshop/Rack", name: "Rack", parts: ["clip", "pin"],
  models: [{ id: "demo-2", name: "Clip plate", extension: "stl" }, { id: "demo-4", name: "Pin plate", extension: "3mf" }]
};
const model: ModelSummary = {
  id: "demo-2", displayName: "Clip plate", folderId: "build", folderName: "build", relativeFolder: "Rack/build",
  primaryExtension: "stl", favorite: false, addedAt: "", modifiedAt: "", missing: false,
  assetCount: 1, bundleMode: "automatic", storageMode: "linked"
};
const native: NurbProject = {
  id: "a", name: "Hinge", addedAt: "2026-01-01", modifiedAt: "2026-02-01",
  parts: [{ name: "shaft" }, { name: "leaf" }]
};
const exportsByModel = new Map(folder.models.map(exported => [exported.id, folder]));
const items = nurbItems([native], [folder]);

function Cards() {
  const { items, failed } = useNurb();
  return <>{failed && <span>Unavailable</span>}{items.map(item => <NurbCard key={item.id} project={item.nurb} />)}</>;
}

let client: QueryClient;
function show(sources: NurbSources) {
  vi.spyOn(api, "nurbSources").mockResolvedValue(sources);
  return render(<QueryClientProvider client={client}>
    <NurbProvider roots={[]}>
      <Sidebar onNewCollection={() => {}} />
      <FilterPanel onClose={() => {}} />
      <Cards />
    </NurbProvider>
  </QueryClientProvider>);
}

describe("Nurb in the library", () => {
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    useAppStore.getState().setLanguage("en");
  });
  afterEach(() => {
    cleanup();
    client.clear();
    useAppStore.setState(useAppStore.getInitialState());
    vi.restoreAllMocks();
  });

  it("shows a single tagged project for two models and no dedicated sidebar entry", async () => {
    vi.spyOn(api, "nurbProjects").mockResolvedValue([native]);
    show({ appPath: "/Applications/nurb.app", databasePath: "/custom/nurb.db", folders: [] });
    await screen.findByText("Hinge");
    const card = screen.getByRole("button", { name: "Hinge · Nurb · 2 models" });
    expect(within(screen.getByRole("navigation")).queryByText("Nurb")).toBeNull();
    fireEvent.click(card);
    const modal = within(screen.getByRole("dialog"));
    fireEvent.click(modal.getByText("leaf"));
    expect(modal.getByText("leaf").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(modal.getByLabelText("Close"));
    expect(screen.getByRole("option", {name: "Nurb (1)"})).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: NURB_TAG } });
    expect(useAppStore.getState().tagFilter).toBe(NURB_TAG);
  });

  it("opens existing models inside one folder project without an installation", async () => {
    const list = vi.spyOn(api, "nurbProjects");
    show({ folders: [folder] });
    fireEvent.click(await screen.findByText("Rack"));
    const modal = within(screen.getByRole("dialog"));
    expect(modal.getByText("clip.py")).toBeTruthy();
    expect(modal.getByText("Pin plate")).toBeTruthy();
    fireEvent.click(modal.getByText("Clip plate"));
    expect(useAppStore.getState().selectedModelId).toBe("demo-2");
    expect(list).not.toHaveBeenCalled();
  });

  it("only requests the selected previews and keeps the automatic filter clearable on an empty library", async () => {
    const preview = vi.spyOn(api, "nurbPreview").mockResolvedValue(new ArrayBuffer(0));
    vi.spyOn(api, "nurbProjects").mockResolvedValue([{
      ...native, parts: [{ name: "shaft", previewId: "first" }, { name: "leaf", previewId: "second" }]
    }]);
    show({ databasePath: "/custom/nurb.db", folders: [] });
    fireEvent.click(await screen.findByText("Hinge"));
    expect(preview).toHaveBeenCalledWith("first");
    expect(preview).not.toHaveBeenCalledWith("second");
    fireEvent.click(screen.getByText("leaf"));
    expect(preview).toHaveBeenCalledWith("second");
    fireEvent.click(within(screen.getByRole("dialog")).getByLabelText("Close"));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: NURB_TAG } });
    client.setQueryData(["nurb-projects", "/custom/nurb.db"], []);
    await screen.findByText("Nurb (0)");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "" } });
    expect(useAppStore.getState().tagFilter).toBe("");
  });

  it("keeps source-only projects accessible if the database is incompatible", async () => {
    vi.spyOn(api, "nurbProjects").mockRejectedValue(new Error("unsupported schema"));
    show({ databasePath: "/nurb.db", folders: [{ ...folder, models: [] }] });
    await screen.findByText("Unavailable");
    fireEvent.click(screen.getByText("Rack"));
    expect(screen.getByText(/No indexed exports yet/)).toBeTruthy();
  });

  it("counts a group only once when exports straddle two pages, preserving ordinary projects", () => {
    const ordinary = { ...model, id: "regular", displayName: "Lamp" };
    const first = libraryItems([ordinary, model], 3, "library", { sort: "name" }, items, exportsByModel);
    const next = libraryItems([ordinary, model, { ...model, id: "demo-4" }], 3, "library", { sort: "name" }, items, exportsByModel);
    expect(first).toEqual(next);
    expect(next.models.map(item => item.displayName)).toEqual(["Hinge", "Lamp", "Rack"]);
    expect(next.total).toBe(3);
  });

  it("searches by part, filters by automatic tag and keeps manual tags and scoped views separate", () => {
    const tagged = (query: object) => libraryItems([], 0, "library", { tagId: NURB_TAG, ...query }, items, exportsByModel);
    expect(tagged({ search: "SHAFT" }).models).toEqual([items[0]]);
    expect(tagged({ format: "3mf" }).models).toEqual([items[1]]);
    expect(tagged({ availability: "offline" }).total).toBe(0);
    expect(tagged({ dateFrom: "2026-01-31" }).models).toEqual([items[0]]);
    expect(libraryItems([model], 1, "favorites", {}, items, exportsByModel).models).toEqual([model]);
    expect(libraryItems([model], 1, "library", {tagId: "personal"}, items, exportsByModel).models).toEqual([model]);
  });
});
