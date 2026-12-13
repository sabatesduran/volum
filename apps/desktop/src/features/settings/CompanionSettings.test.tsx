/** @vitest-environment jsdom */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setAppLanguage } from "../../lib/i18n";
import type { CompanionStatus } from "../../types";
import { CompanionSettings } from "./CompanionSettings";

const mocks = vi.hoisted(() => ({
  companionStatus: vi.fn(),
  beginCompanionTailnetSignIn: vi.fn(),
  openExternal: vi.fn(),
  setCompanionNetwork: vi.fn(),
  setCompanionEnabled: vi.fn(),
  setCompanionShareNurb: vi.fn(),
  revokeCompanionDevice: vi.fn(),
  createCompanionPairing: vi.fn(),
  generateQr: vi.fn(),
}));

vi.mock("../../lib/tauri/api", () => ({ api: mocks }));
vi.mock("qrcode", () => ({ default: { toDataURL: mocks.generateQr } }));

const status: CompanionStatus = {
  enabled: false, running: false, serverId: "server", port: 80, devices: [],
  organizationWrites: false, photoUploads: false, shareNurb: false, networkMode: "embedded-tailscale",
  tailnetAvailable: true, tailnetState: "signed-out", tailnetHostname: "volum",
};

async function openSettings() {
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><CompanionSettings /></QueryClientProvider>);
  await screen.findByRole("button", { name: "Sign in with browser" });
  return client;
}

describe("Companion Tailscale setup", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setAppLanguage("en");
    mocks.companionStatus.mockResolvedValue(status);
    mocks.openExternal.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("removes the previous QR code after edits and handles clipboard and QR failures", async () => {
    mocks.companionStatus.mockResolvedValue({ ...status, enabled: true, running: true, tailnetState: "connected" });
    mocks.createCompanionPairing.mockResolvedValue({
      baseUrl: "https://volum.test", qrPayload: "{}", serverName: "Desktop", transport: "https",
      expiresAt: new Date(Date.now() + 300_000).toISOString()
    });
    mocks.generateQr.mockResolvedValueOnce("data:image/png;base64,AAAA").mockRejectedValueOnce(new Error("Too long"));
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) } });
    render(<QueryClientProvider client={new QueryClient()}><CompanionSettings /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Pair a device" }));
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByAltText("Companion pairing QR code");
    fireEvent.click(dialog.getByRole("button", { name: "Copy address" }));
    expect((await dialog.findByRole("alert")).textContent).toContain("copy it manually");
    fireEvent.change(dialog.getByLabelText("Connection address"), { target: { value: "https://another.test" } });
    expect(dialog.queryByAltText("Companion pairing QR code")).toBeNull();
    expect((await dialog.findByRole("alert")).textContent).toContain("Couldn’t create the QR code");
  });

  it("copies the edited QR payload for Desktop without replacing its one-use secret", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    mocks.companionStatus.mockResolvedValue({ ...status, enabled: true, running: true, tailnetState: "connected" });
    mocks.createCompanionPairing.mockResolvedValue({
      baseUrl: "http://volum.example.ts.net", qrPayload: JSON.stringify({ secret: "one-use", serverId: "test" }),
      serverName: "Desktop", transport: "tailscale-http", expiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
    mocks.generateQr.mockResolvedValue("data:image/png;base64,AAAA");
    render(<QueryClientProvider client={new QueryClient()}><CompanionSettings /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Pair a device" }));
    const dialog = within(await screen.findByRole("dialog"));
    const address = dialog.getByLabelText("Connection address");
    fireEvent.change(address, { target: { value: "http://203.0.113.1" } });
    const copy = dialog.getByRole("button", { name: "Copy pairing data" });
    expect(copy.hasAttribute("disabled")).toBe(true);
    fireEvent.change(address, { target: { value: "https://studio.example.com/" } });
    fireEvent.click(copy);
    await dialog.findByText("Copied");
    expect(JSON.parse(writeText.mock.calls[0][0])).toEqual({ secret: "one-use", serverId: "test", baseUrl: "https://studio.example.com", transport: "https" });
  });

  it("saves a Cloudflare Tunnel only with a valid HTTPS origin and a fixed local service", async () => {
    const publicUrl = "https://studio.example.com";
    mocks.setCompanionNetwork.mockResolvedValue({ ...status, networkMode: "cloudflare-tunnel", bindAddress: "127.0.0.1", publicUrl });
    await openSettings();
    fireEvent.click(screen.getByRole("radio", { name: /Cloudflare Tunnel/ }));
    const local = screen.getByLabelText("Local service for cloudflared") as HTMLInputElement;
    expect(local.value).toBe("http://127.0.0.1:43821");
    expect(local.readOnly).toBe(true);
    const input = screen.getByLabelText("Public HTTPS address");
    const save = screen.getByRole("button", { name: "Save network settings" });
    for (const value of ["http://10.0.0.1", publicUrl + "/app", "https://user:pass@example.org"]) {
      fireEvent.change(input, { target: { value } });
      expect(save.hasAttribute("disabled")).toBe(true);
    }
    fireEvent.change(input, { target: { value: publicUrl } });
    fireEvent.click(save);
    await screen.findByText("Network settings saved.");
    expect(mocks.setCompanionNetwork).toHaveBeenCalledWith("cloudflare-tunnel", undefined, publicUrl, undefined);
    expect(mocks.beginCompanionTailnetSignIn).not.toHaveBeenCalled();
  });

  it("shares Nurb only on request, independently of write permissions", async () => {
    const running = { ...status, enabled: true, running: true };
    mocks.companionStatus.mockResolvedValue(running);
    mocks.setCompanionShareNurb.mockResolvedValue({ ...running, shareNurb: true });
    render(<QueryClientProvider client={new QueryClient()}><CompanionSettings /></QueryClientProvider>);
    const toggle = await screen.findByRole("switch", { name: "Share Nurb projects", checked: false });
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"));
    expect(mocks.setCompanionShareNurb).toHaveBeenCalledWith(true);
    expect(screen.getByRole("switch", { name: "Allow organization changes", checked: false })).toBeTruthy();
  });

  it("uses the chosen network only after saving it", async () => {
    mocks.setCompanionNetwork.mockResolvedValue({ ...status, networkMode: "system-tailscale" });
    mocks.setCompanionEnabled.mockResolvedValue({ ...status, networkMode: "system-tailscale", enabled: true, running: true });
    await openSettings();
    const toggle = screen.getByRole("switch", { name: "Mobile access" });
    fireEvent.click(screen.getByRole("radio", { name: /System Tailscale/ }));
    expect(toggle.hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Save network settings" }));
    await screen.findByText("Network settings saved.");
    fireEvent.click(toggle);
    await screen.findByRole("switch", { name: "Allow organization changes" });
    expect(screen.getByRole("switch", { name: "Allow photo uploads" })).toBeTruthy();
    expect(mocks.setCompanionEnabled).toHaveBeenCalledWith(true);
    expect(mocks.beginCompanionTailnetSignIn).not.toHaveBeenCalled();
  });

  it("reports failed revocation without removing the paired device", async () => {
    mocks.companionStatus.mockResolvedValue({
      ...status, enabled: true, running: true, tailnetState: "connected",
      devices: [{ id: "phone", name: "Phone", platform: "iOS" }]
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mocks.revokeCompanionDevice.mockRejectedValue(new Error("Could not revoke"));
    render(<QueryClientProvider client={new QueryClient()}><CompanionSettings /></QueryClientProvider>);
    const revoke = await screen.findByRole("button", { name: "Revoke Phone" });
    fireEvent.click(revoke);
    expect((await screen.findByRole("alert")).textContent).toBe("Could not revoke");
    expect(revoke.hasAttribute("disabled")).toBe(false);
  });

  it.each(["en", "ca", "es"] as const)("labels the built-in option Tailscale in %s", async (language) => {
    setAppLanguage(language);
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><CompanionSettings /></QueryClientProvider>);
    const selected = await screen.findByRole("radio", { checked: true });
    expect(within(selected).getByText("Tailscale", { exact: true })).toBeTruthy();
  });

  it("opens and can reopen the Tailscale browser approval URL", async () => {
    const tailnetAuthUrl = "https://login.tailscale.com/a/example";
    mocks.beginCompanionTailnetSignIn.mockResolvedValue({
      ...status, enabled: true, tailnetState: "needs-login", tailnetAuthUrl,
    });
    await openSettings();
    fireEvent.click(screen.getByRole("button", { name: "Sign in with browser" }));
    const reopen = await screen.findByRole("button", { name: "Reopen sign-in" });
    const connection = within(screen.getByRole("status"));
    expect(connection.getByText("Approve this Desktop in your browser, then return here to pair your phone.")).toBeTruthy();
    expect(connection.queryByText(/Turn on access/)).toBeNull();
    expect(mocks.beginCompanionTailnetSignIn).toHaveBeenCalledWith("volum", undefined);
    expect(mocks.openExternal).toHaveBeenCalledWith(tailnetAuthUrl);
    fireEvent.click(reopen);
    expect(mocks.openExternal).toHaveBeenCalledTimes(2);
  });

  it("submits an auth key without opening the browser", async () => {
    mocks.beginCompanionTailnetSignIn.mockResolvedValue({
      ...status, enabled: true, running: true, tailnetState: "connected",
    });
    const key = "tskey-auth-example";
    await openSettings();
    const disclosure = screen.getByText("Use an auth key").closest("details")!;
    expect(disclosure.open).toBe(false);
    fireEvent.click(within(disclosure).getByText("Use an auth key"));
    expect(disclosure.open).toBe(true);
    const input = screen.getByLabelText("Tailscale auth key") as HTMLInputElement;
    fireEvent.change(input, { target: { value: key } });
    fireEvent.click(screen.getByRole("button", { name: "Connect using auth key" }));
    expect(input.value).toBe("");
    await screen.findByText("Available on your selected network");
    expect(mocks.beginCompanionTailnetSignIn).toHaveBeenCalledWith("volum", key);
    expect(mocks.openExternal).not.toHaveBeenCalled();
  });

  it("keeps manual network edits when status is refreshed", async () => {
    const client = await openSettings();
    fireEvent.click(screen.getByRole("radio", { name: /Custom/ }));
    fireEvent.change(screen.getByLabelText("Listen on this private IP"), { target: { value: "192.168.1.20" } });
    fireEvent.change(screen.getByLabelText("Address clients will use"), { target: { value: "http://192.168.1.20:43821" } });
    await act(async () => { client.setQueryData(["companion-status"], { ...status, enabled: true }); });
    fireEvent.click(screen.getByRole("button", { name: "Save network settings" }));
    await waitFor(() => expect(mocks.setCompanionNetwork).toHaveBeenCalledWith("custom", "192.168.1.20", "http://192.168.1.20:43821", undefined));
  });
});
