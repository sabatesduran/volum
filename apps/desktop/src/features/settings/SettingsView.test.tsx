/** @vitest-environment jsdom */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { check } from "@tauri-apps/plugin-updater";
import { save } from "@tauri-apps/plugin-dialog";
import { api } from "../../lib/tauri/api";
import { fetchRandomDidacProjects } from "../../lib/didac-projects";
import { useAppStore } from "../../app/store";
import { useUpdateStore } from "../updates/updateStore";
import type { BackendConnectionStatus, LibraryRoot } from "../../types";
import { SettingsView } from "./SettingsView";

vi.mock("@tauri-apps/plugin-updater", () => ({ check: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn(), save: vi.fn() }));
vi.mock("../../lib/tauri/api", async importOriginal => {
  const actual = await importOriginal<typeof import("../../lib/tauri/api")>();
  return { ...actual, isTauri: () => true };
});
vi.mock("../../lib/didac-projects", () => ({ fetchRandomDidacProjects: vi.fn(async () => []) }));

const local: BackendConnectionStatus = { mode: "local", online: true, configured: false, mirrorEnabled: false };
const root: LibraryRoot = { id: "models", rootKind: "linked", status: "online", path: "/Models", displayName: "Models", modelCount: 2 };
const managed: LibraryRoot = { ...root, rootKind: "managed", id: "home", path: "/Home" };
const button = (name: string | RegExp) => screen.getByRole("button", { name });

let client: QueryClient;
function show(section: string, roots = [managed, root], connection = local) {
  window.history.replaceState(null, "", "#" + section);
  return render(<QueryClientProvider client={client}><SettingsView connection={connection} roots={roots} /></QueryClientProvider>);
}

describe("Desktop settings", () => {
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    useAppStore.getState().setLanguage("en");
    vi.resetAllMocks();
  });
  afterEach(() => {
    cleanup();
    client.clear();
    vi.restoreAllMocks();
  });

  it("opens every local section and keeps the selected link in sync with the URL", async () => {
    show("general");
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    const links = within(nav).getAllByRole("link");
    expect(links).toHaveLength(10);
    for (const link of links) {
      fireEvent.click(link);
      expect(link.getAttribute("aria-current")).toBe("page");
      expect(window.location.hash).toBe(link.getAttribute("href"));
      expect(document.querySelector(".settings-content > section")?.id).toBe(window.location.hash.slice(1));
    }
    window.history.replaceState(null, "", "#developer");
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(await screen.findByRole("heading", { name: "Advanced" })).toBeTruthy();
  });

  it("persists the selected theme and updates navigation immediately after a language change", () => {
    show("general");
    fireEvent.click(button("Dark"));
    expect(button("Dark").getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("volum:theme")).toBe("dark");
    fireEvent.change(screen.getByLabelText("App language"), { target: { value: "ca" } });
    expect(screen.getByRole("link", { name: "Avançat" })).toBeTruthy();
    expect(document.documentElement.lang).toBe("ca");
  });

  it("opens advanced settings from the library connection link", () => {
    show("library");
    fireEvent.click(screen.getByRole("link", { name: /Connect to a server/ }));
    expect(window.location.hash).toBe("#advanced");
  });

  it("does not remove a linked folder without confirmation", async () => {
    const remove = vi.spyOn(api, "removeRoot").mockResolvedValue(undefined);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    show("library");
    fireEvent.click(button("Remove Models"));
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(remove).not.toHaveBeenCalled();
    await waitFor(() => expect(button("Remove Models").hasAttribute("disabled")).toBe(false));
    fireEvent.click(button("Remove Models"));
    await waitFor(() => expect(remove).toHaveBeenCalledWith(root.id));
  });

  it("does not save blank or negative prices and preserves the entered material after a failure", async () => {
    const material = vi.spyOn(api, "saveMaterial").mockRejectedValue(new Error("Could not save"));
    show("materials");
    fireEvent.change(screen.getByLabelText("Material name"), { target: { value: "  Blue PLA  " } });
    const price = screen.getByLabelText("Spool price");
    for (const value of ["", "-1"]) {
      fireEvent.change(price, { target: { value } });
      expect(button("Add preset").hasAttribute("disabled")).toBe(true);
    }
    fireEvent.change(price, { target: { value: "12.35" } });
    fireEvent.click(button("Add preset"));
    expect((await screen.findByRole("alert")).textContent).toBe("Could not save");
    expect(material).toHaveBeenCalledWith(expect.objectContaining({ name: "Blue PLA", spoolPriceMinor: 1235 }));
    expect((screen.getByLabelText("Material name") as HTMLInputElement).value).toBe("  Blue PLA  ");
  });

  it("respects read-only remote libraries and hides local-only tools", () => {
    client.setQueryData(["remote-status", "nas"], { capabilities: { organizationWrites: false } });
    show("materials", [], { ...local, mode: "remote", serverId: "nas" });
    expect(screen.getByText(/does not allow changes to materials/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add preset" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Advanced" })).toBeNull();
    expect(screen.getByRole("link", { name: "Remote library" })).toBeTruthy();
  });

  it("keeps the previous slicer configuration if saving a change fails", async () => {
    vi.spyOn(api, "savePreference").mockRejectedValue(new Error("Disk full"));
    const config = { enabledIds: ["bambu-studio"], defaultId: "bambu-studio", customApps: [] };
    client.setQueryData(["preferences"], { slicer_config: JSON.stringify(config) });
    show("applications");
    fireEvent.click(await screen.findByRole("button", { name: "Disable Bambu Studio" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Disk full");
    expect(button("Default").getAttribute("aria-pressed")).toBe("true");
  });

  it("scans only available folders and identifies the folder that failed", async () => {
    const scan = vi.spyOn(api, "startScan").mockResolvedValueOnce(undefined).mockRejectedValueOnce("Unavailable");
    show("advanced", [managed, root, { ...root, id: "busy", status: "scanning" }, { ...root, id: "offline", status: "offline" }]);
    fireEvent.click(button("Scan now"));
    expect((await screen.findByRole("alert")).textContent).toContain("Models — Unavailable");
    expect(scan.mock.calls).toEqual([["home"], ["models"]]);
  });

  it("asks before clearing generated previews and reports completion", async () => {
    const clear = vi.spyOn(api, "clearPreviewCache").mockResolvedValue(undefined);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    show("advanced");
    fireEvent.click(button("Clear cache"));
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(clear).not.toHaveBeenCalled();
    await waitFor(() => expect(button("Clear cache").hasAttribute("disabled")).toBe(false));
    fireEvent.click(button("Clear cache"));
    expect((await screen.findByRole("status")).textContent).toContain("Preview cache cleared");
    expect(clear).toHaveBeenCalledOnce();
  });

  it("redacts diagnostic paths and handles export cancellation and errors", async () => {
    vi.mocked(save).mockResolvedValueOnce("/report.json").mockResolvedValueOnce(null).mockResolvedValueOnce("/data.json");
    const diagnostics = vi.spyOn(api, "exportDiagnostics").mockResolvedValue(undefined);
    const metadata = vi.spyOn(api, "exportMetadata").mockRejectedValue(new Error("Read-only folder"));
    show("advanced");
    fireEvent.click(button("Export diagnostics"));
    expect((await screen.findByRole("status")).textContent).toContain("/report.json");
    expect(diagnostics).toHaveBeenCalledWith("/report.json", true);
    fireEvent.click(screen.getByRole("link", { name: "Privacy & data" }));
    fireEvent.click(button("Export metadata"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(button("Export metadata").hasAttribute("disabled")).toBe(false));
    expect(metadata).not.toHaveBeenCalled();
    fireEvent.click(button("Export metadata"));
    expect((await screen.findByRole("alert")).textContent).toBe("Read-only folder");
  });

  it("clears WebDAV credentials and locations when switching to a folder", () => {
    show("backups");
    fireEvent.click(button("Add destination"));
    fireEvent.click(button(/WebDAV/));
    fireEvent.change(screen.getByLabelText("WebDAV folder URL"), { target: { value: "https://nas.example.com/" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test" } });
    fireEvent.click(button(/^Folder/));
    expect(screen.queryByDisplayValue("https://nas.example.com/")).toBeNull();
    fireEvent.click(button(/WebDAV/));
    expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("");
  });

  it("offers a retry when About receives an empty list and reports a failed external link", async () => {
    vi.mocked(fetchRandomDidacProjects).mockResolvedValueOnce([]).mockResolvedValueOnce([
      { name: "Project", description: "Demo", url: "https://example.test/", imageUrl: "https://example.test/image.png" }
    ]);
    vi.spyOn(api, "openExternal").mockRejectedValue(new Error("No browser"));
    show("about");
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    fireEvent.click(await screen.findByRole("button", { name: /Project Demo/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("No browser");
  });

  it("can retry a failed manual update check", async () => {
    vi.mocked(check).mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(null);
    useUpdateStore.setState({ phase: "idle" });
    show("updates");
    fireEvent.click(button("Check for updates"));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Volum is up to date.")).toBeTruthy();
    expect(check).toHaveBeenCalledTimes(2);
  });
});
