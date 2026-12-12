/** @vitest-environment jsdom */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "../../app/store";
import type { ViewerGeometry } from "../../components/ModelViewer";
import { setAppLanguage } from "../../lib/i18n";
import { api } from "../../lib/tauri/api";
import { ModelDetailView } from "./ModelDetailView";

vi.mock("../../components/ModelViewer", () => ({
  ModelViewer: ({ plateIndex, hideBuildPlate, onGeometry }: {
    plateIndex?: number;
    hideBuildPlate: boolean;
    onGeometry: (geometry: ViewerGeometry) => void;
  }) => <button onClick={() => onGeometry({
    dimensionsMm: [plateIndex ?? 10, 20, 30], triangleCount: 20, hasBuildPlate: true
  })}>Load {plateIndex ?? "all"} {hideBuildPlate ? "without bed" : "with bed"}</button>
}));

async function openProject(multiple = false) {
  setAppLanguage("en");
  const project = await api.model("demo-1");
  if (multiple) {
    project.assets[0].metadata.threeMf!.plates = [
      { index: 1, objectCount: 0, thumbnail: false },
      { index: 2, objectCount: 1, thumbnail: false },
      { index: 3, objectCount: 1, thumbnail: false },
    ];
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["model", project.id], project);
  useAppStore.getState().selectModel(project.id);
  return render(<QueryClientProvider client={client}><ModelDetailView modelId={project.id} /></QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  useAppStore.setState(useAppStore.getInitialState());
});

describe("project viewer", () => {
  it("keeps the single-plate overview compact and preserves drafts when the inspector is hidden", async () => {
    const { container } = await openProject();
    expect(container.querySelectorAll(".inspector-scroll > details:not([open])")).toHaveLength(4);
    expect(screen.queryByLabelText("3MF plate")).toBeNull();
    fireEvent.click(screen.getByText("Load all with bed"));
    expect(screen.getByLabelText("Hide print bed").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByLabelText("More actions"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("Rename project")).toBeNull();
    expect(useAppStore.getState().selectedModelId).toBe("demo-1");
    fireEvent.click(screen.getByText("Notes & documentation"));
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Keep this draft" } });
    fireEvent.click(screen.getByLabelText("Hide project details"));
    expect(screen.queryByRole("complementary")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("complementary").hidden).toBe(false);
    expect(screen.getByDisplayValue("Keep this draft")).toBeTruthy();
  });

  it("changes plates from either control without resetting bed visibility", async () => {
    await openProject(true);
    const selector = screen.getByLabelText<HTMLSelectElement>("3MF plate");
    expect(selector.value).toBe("2");
    fireEvent.click(screen.getByText("Load 2 with bed"));
    expect(screen.getByText("2 × 20 × 30 mm")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Hide print bed"));
    fireEvent.change(selector, { target: { value: "3" } });
    fireEvent.click(screen.getByText("Load 3 without bed"));
    expect(screen.getByText("3 × 20 × 30 mm")).toBeTruthy();
    fireEvent.click(screen.getByText("Print profile & cost"));
    expect(screen.getByRole("button", { name: /Plate 3/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /All plates/ }));
    expect(selector.value).toBe("");
    fireEvent.click(screen.getByText("Load all without bed"));
    expect(screen.getByText("142 × 142 × 228 mm")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Show print bed"));
    expect(screen.getByText("Load all with bed")).toBeTruthy();
  });
});
