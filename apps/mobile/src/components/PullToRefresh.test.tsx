// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PullToRefresh } from "./PullToRefresh";

afterEach(cleanup);

it("only refreshes on a completed downward pull outside overlays and horizontal strips", async () => {
  const refresh = vi.fn(async () => undefined);
  render(<main>
    <PullToRefresh onRefresh={refresh} />
    <div className="sheet-scrim">Sheet</div>
    <div className="collection-strip">Strip</div>
    <div>Page</div>
  </main>);
  const pull = (text: string, cancel = false, horizontal = 0) => {
    const target = screen.getByText(text);
    fireEvent.touchStart(target, { touches: [{ clientY: 0, clientX: 0 }] });
    fireEvent.touchMove(target, { touches: [{ clientY: 170, clientX: horizontal }] });
    if (cancel) fireEvent.touchCancel(target);
    else fireEvent.touchEnd(target);
  };
  pull("Sheet");
  pull("Strip");
  pull("Page", true);
  pull("Page", false, 220);
  expect(refresh).not.toHaveBeenCalled();
  pull("Page");
  expect(refresh).toHaveBeenCalledOnce();
  await screen.findByRole("status", { name: "Pull to refresh" });
});
