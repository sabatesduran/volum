/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useAppStore } from "../app/store";
import { Sidebar } from "./Sidebar";

afterEach(() => {
  cleanup();
  useAppStore.setState(useAppStore.getInitialState());
  localStorage.removeItem("volum:sidebar-collapsed");
});

it("keeps navigation available in the compact sidebar and remembers the chosen width", () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  render(<QueryClientProvider client={client}><Sidebar onNewCollection={vi.fn()} /></QueryClientProvider>);

  fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar", expanded: true }));
  expect(screen.queryByText("Favorites")).toBeNull();
  expect(localStorage.getItem("volum:sidebar-collapsed")).toBe("true");

  fireEvent.click(screen.getByRole("button", { name: "Favorites" }));
  fireEvent.click(screen.getByRole("button", { name: "Expand sidebar", expanded: false }));
  expect(screen.getByText("Favorites").closest("button")?.classList.contains("is-active")).toBe(true);
  expect(localStorage.getItem("volum:sidebar-collapsed")).toBe("false");
});
