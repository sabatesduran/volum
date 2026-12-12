/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NewProjectDialog } from "./NewProjectDialog";

const { createProject, backendMode } = vi.hoisted(() => ({
  backendMode: vi.fn(() => "local"),
  createProject: vi.fn(async () => "linked-project")
}));

vi.mock("../lib/tauri/api", () => ({
  backendMode,
  isTauri: () => false,
  api: {
    managedLibrary: async () => ({ root: backendMode() === "remote" ? { id: "nas" } : null, projectsPath: null, inboxPath: null, trashPath: null }),
    libraryAssets: async () => [],
    configureManagedLibrary: vi.fn(),
    createProject
  }
}));

describe("new project storage choices", () => {
  beforeEach(() => { createProject.mockClear(); backendMode.mockReturnValue("local"); });
  afterEach(cleanup);

  it("only offers uploads for a NAS library", async () => {
    backendMode.mockReturnValue("remote");
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><NewProjectDialog onClose={vi.fn()} /></QueryClientProvider>);
    expect(screen.queryByText("Move into Volum")).toBeNull();
    expect(screen.queryByText("Keep linked")).toBeNull();
    expect(screen.queryByText("Choose from library")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Choose files…" }));
    await screen.findByText("Managed library");
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));
    await waitFor(() => expect(createProject).toHaveBeenCalledWith(expect.objectContaining({
      name: "model", transferMode: "copy", assetIds: [],
    })));
  });

  it("can keep a file selected from disk linked", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <NewProjectDialog onClose={vi.fn()} />
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Choose files…" }));
    const keepLinked = screen.getByText("Keep linked").closest("button");
    await waitFor(() => expect(keepLinked?.disabled).toBe(false));
    fireEvent.click(keepLinked!);
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));

    await waitFor(() => expect(createProject).toHaveBeenCalledWith({
      name: "model",
      filePaths: ["/Users/you/Downloads/model.stl"],
      assetIds: [],
      transferMode: "link"
    }));
  });
});
