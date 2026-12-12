/** @vitest-environment jsdom */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "../../app/store";
import { Topbar } from "../../components/Topbar";
import { setAppLanguage } from "../../lib/i18n";
import * as backend from "../../lib/tauri/api";
import type { LibraryRoot } from "../../types";
import { FirstLibraryState, LibraryView } from "./LibraryView";

const root = (overrides: Partial<LibraryRoot>): LibraryRoot => ({
  id: "root",
  path: "/Models",
  displayName: "Models",
  status: "online",
  lastScanAt: "2026-09-25T00:00:00Z",
  modelCount: 0,
  rootKind: "linked",
  ...overrides
});

describe("library controls", () => {
  beforeEach(() => setAppLanguage("en"));
  afterEach(() => {
    cleanup();
    useAppStore.setState(useAppStore.getInitialState());
    vi.restoreAllMocks();
  });

  it("opens project creation and package import directly", () => {
    const actions = { onNewProject: vi.fn(), onProjectImport: vi.fn() };
    render(<Topbar {...actions} />);
    expect(screen.queryByRole("button", { name: "Filter" })).toBeNull();
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    expect(actions.onNewProject).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Import project" }));
    expect(actions.onProjectImport).toHaveBeenCalledOnce();
  });

  it("hides imports for a remote library", () => {
    vi.spyOn(backend, "backendMode").mockReturnValue("remote");
    render(<Topbar onNewProject={vi.fn()} onProjectImport={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Import project" })).toBeNull();
  });

  it("filters projects from the library header and keeps the count after dismissal", async () => {
    const models = vi.spyOn(backend.api, "models").mockResolvedValue({ items: [], total: 0 });
    render(<QueryClientProvider client={new QueryClient()}>
      <LibraryView roots={[root({})]} onNewCollection={vi.fn()} onNewProject={vi.fn()} />
    </QueryClientProvider>);
    const header = within(screen.getByRole("heading", { level: 1 }).closest("header")!);
    const filter = header.getByRole("button", { name: "Filter" });
    fireEvent.click(filter);
    fireEvent.click(await screen.findByRole("button", { name: "STL" }));
    expect(models).toHaveBeenCalledWith(expect.objectContaining({ format: "stl" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("Quick filters")).toBeNull();
    expect(screen.getByRole("button", { name: "Filter · 1" })).toBe(document.activeElement);
  });
});

describe("first library state", () => {
  beforeEach(() => setAppLanguage("en"));
  afterEach(cleanup);

  it("gives an empty managed library useful next actions", () => {
    const onAddFolder = vi.fn();
    const onNewProject = vi.fn();
    render(<FirstLibraryState roots={[root({ rootKind: "managed" })]} addingFolder={false} error="" onAddFolder={onAddFolder} onNewProject={onNewProject} />);

    expect(screen.getByText("Your Volum library is ready")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    fireEvent.click(screen.getByRole("button", { name: "Add existing folder" }));
    expect(onNewProject).toHaveBeenCalledOnce();
    expect(onAddFolder).toHaveBeenCalledOnce();
  });

  it("explains that the initial scan is still making progress", () => {
    render(<FirstLibraryState roots={[root({ status: "scanning", lastScanAt: undefined })]} addingFolder={false} error="" onAddFolder={vi.fn()} onNewProject={vi.fn()} />);

    expect(screen.getByText("Finding your 3D projects…")).not.toBeNull();
    expect(screen.queryByText("No supported 3D files found")).toBeNull();
  });

  it("distinguishes a completed empty scan from loading", () => {
    render(<FirstLibraryState roots={[root({})]} addingFolder={false} error="" onAddFolder={vi.fn()} onNewProject={vi.fn()} />);

    expect(screen.getByText("No supported 3D files found")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Choose another folder" })).not.toBeNull();
  });
});
