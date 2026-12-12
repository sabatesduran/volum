// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  getOfflineProject: vi.fn(),
  requestJson: vi.fn(),
}));

vi.mock("../../lib/offline", () => ({
  downloadOfflineProject: vi.fn(),
  getOfflineProject: mocks.getOfflineProject,
  removeOfflineProject: vi.fn(),
}));

vi.mock("../../lib/transport", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../lib/transport")>(),
  requestJson: mocks.requestJson,
}));

vi.mock("./ProjectMedia", () => ({ ProjectImage: () => null }));

import { ProjectDetailScreen } from "./ProjectDetailScreen";
import { visualJsonResponse } from "../../visualFixtures";
import type { Credential } from "../../types";

const credential: Credential = {
  serverId: "server-1",
  serverName: "Workshop",
  baseUrl: "http://192.168.1.20:43821",
  deviceId: "device-1",
  token: "device-token",
};

afterEach(cleanup);

describe("project detail", () => {
  it.each([
    { canWrite: false, photosEnabled: true, filesEnabled: false },
    { canWrite: true, photosEnabled: false, filesEnabled: false },
    { canWrite: true, photosEnabled: true, filesEnabled: true },
  ])("separates library, photo and file permissions %o", async (permissions) => {
    mocks.getOfflineProject.mockResolvedValue(undefined);
    mocks.requestJson.mockImplementation(async (_credential, path) => visualJsonResponse(path));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}>
      <ProjectDetailScreen credential={credential} id="project-flexi-rex" {...permissions} onBack={vi.fn()} onOpen={vi.fn()} />
    </QueryClientProvider>);
    await screen.findByText("Flexi Rex · Stronger Links");
    expect(Boolean(screen.queryByRole("button", { name: "Rename project" }))).toBe(permissions.canWrite);
    expect(Boolean(screen.queryByRole("button", { name: "Add a 3D file" }))).toBe(permissions.filesEnabled);
    if (!permissions.photosEnabled) {
      expect(screen.queryByRole("button", { name: "Take photo" })).toBeNull();
      return;
    }
    await screen.findByRole("button", { name: "Take photo" });
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [new File(["photo"], "new.jpg", { type: "image/jpeg" })] },
    });
    expect(screen.getByRole("dialog", { name: "Add photo" })).toBeTruthy();
    expect(Boolean(screen.queryByRole("checkbox", { name: /Use as project cover/ }))).toBe(permissions.canWrite);
  });

  it("keeps loading a freshly saved project that has no offline copy", async () => {
    mocks.getOfflineProject.mockResolvedValue(undefined);
    mocks.requestJson.mockReturnValue(new Promise(() => undefined));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(<QueryClientProvider client={queryClient}><ProjectDetailScreen credential={credential} id="project-1" canWrite photosEnabled filesEnabled onBack={vi.fn()} onOpen={vi.fn()} /></QueryClientProvider>);

    await vi.waitFor(() => expect(mocks.getOfflineProject).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByRole("status", { name: "Loading project" })).toBeTruthy();
    expect(screen.queryByText("Could not load Volum")).toBeNull();
  });
});
