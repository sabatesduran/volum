import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
}

test("pairing screen", async ({ page }) => {
  await page.goto("/visual.html?screen=pairing");
  await expect(page.getByRole("heading", { name: /From library/ })).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("pairing.png");
});

test("pairing address review explains private HTTP", async ({ page }) => {
  await page.goto("/visual.html?screen=pairing");
  await page.getByRole("button", { name: "Enter pairing data manually" }).click();
  await page.getByLabel("Pairing data").fill(JSON.stringify({
    version: 1,
    serverId: "visual-server",
    serverName: "Workshop Mac",
    baseUrl: "http://100.64.0.20:43821",
    secret: "visual-one-use-secret",
    expiresAt: "2999-01-01T00:00:00Z",
    transport: "tailscale-http",
  }));
  await page.getByRole("button", { name: "Review connection" }).click();
  await expect(page.getByText("Verify the address before connecting")).toBeVisible();
  await page.getByLabel("Server address").fill("http://192.168.1.20:43821");
  await expect(page.getByText("Trust this private HTTP connection")).toBeVisible();
  await expect(page.getByRole("button", { name: "Verify and connect" })).toBeDisabled();
  await settle(page);
  await expect(page).toHaveScreenshot("pairing-private-http.png");
});

test("demo library opens without pairing", async ({ page }) => {
  await page.goto("/visual.html?screen=pairing");
  await page.getByRole("button", { name: "Explore the demo library" }).click();
  await expect(page.getByText("4 projects")).toBeVisible();
  await expect(page.getByText("DEMO LIBRARY")).toHaveCount(0);
});

test("library grid", async ({ page }) => {
  await page.goto("/visual.html");
  await expect(page.getByText("247 projects")).toBeVisible();
  await expect(page.getByText("3DBenchy Calibration Boat")).toBeVisible();
  await expect(page.locator(".mobile-header .brand")).toHaveCount(0);
  await settle(page);
  await expect(page).toHaveScreenshot("library.png");
});

test("library uses a fallback for missing previews", async ({ page }) => {
  await page.goto("/visual.html?media=missing");
  await expect(page.getByText("247 projects")).toBeVisible();
  await expect(page.getByText("No preview").first()).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("library-missing-previews.png");
});

test("connection error offers a clear retry", async ({ page }) => {
  await page.goto("/visual.html?connection=offline");
  await expect(page.getByText("Could not connect to the server")).toBeVisible();
  await expect(page.getByText("Check your network and the server address in Settings. If your computer hosts the library, keep Volum open with Mobile access enabled.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("connection-error.png");
});

test("a saved project survives a restart without the NAS", async ({ page }) => {
  await page.goto("/visual.html");
  await page.getByRole("button", { name: /3DBenchy Calibration Boat/ }).click();
  await page.locator(".offline-card").getByRole("button", { name: "Download" }).click();
  await expect(page.getByText("Available offline", { exact: true })).toBeVisible({ timeout: 15_000 });

  await page.goto("/visual.html?connection=offline");
  await expect(page.getByText("Showing saved projects")).toBeVisible();
  await expect(page.locator(".project-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Filter and sort" }).click();
  await page.getByRole("combobox", { name: "Format" }).selectOption("3mf");
  await page.getByRole("button", { name: "Show projects" }).click();
  await expect(page.locator(".project-card__format")).toHaveText("3mf");
  const search = page.getByRole("textbox", { name: "Search projects" });
  await search.fill("boat absent");
  await expect(page.getByText("No projects found")).toBeVisible();
  await search.fill("boat speed");
  await expect(page.locator(".project-card")).toHaveCount(1);
  await page.getByRole("button", { name: /3DBenchy Calibration Boat/ }).click();
  await expect(page.getByRole("heading", { name: "3DBenchy Calibration Boat" })).toBeVisible();
  await expect(page.getByRole("button", { name: "View in 3D", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Share project files" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Add a 3D file" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Rename project" })).toHaveCount(0);
  await page.getByRole("button", { name: "View in 3D", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open object list" })).toContainText("1 object", { timeout: 15_000 });
});

test("library filter sheet", async ({ page }) => {
  await page.goto("/visual.html");
  await expect(page.getByText("247 projects")).toBeVisible();
  await page.getByRole("button", { name: "Filter and sort" }).click();
  await expect(page.getByRole("heading", { name: "Filter & sort" })).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("library-filters.png");
});

test("project QR explanation", async ({ page }) => {
  await page.goto("/visual.html");
  await expect(page.getByText("247 projects")).toBeVisible();
  await page.getByRole("button", { name: "Open project scanner" }).click();
  await expect(page.getByRole("heading", { name: "Open a shared project" })).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("project-qr-explainer.png");
});

test("project scanner can always be cancelled", async ({ page }) => {
  await page.goto("/visual.html");
  await expect(page.getByText("247 projects")).toBeVisible();
  await page.getByRole("button", { name: "Open project scanner" }).click();
  await page.getByRole("button", { name: "Scan project QR" }).click();
  await expect(page.getByRole("heading", { name: "Scan a project QR" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel scan" }).first().click();
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Scan a project QR" })).not.toBeVisible();
});

test("pairing scanner can always be cancelled", async ({ page }) => {
  await page.goto("/visual.html?screen=pairing");
  await page.getByRole("button", { name: "Scan pairing code" }).click();
  await expect(page.getByRole("heading", { name: "Scan the pairing code" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel scan" }).first().click();
  await expect(page.getByRole("heading", { name: /From library/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Scan the pairing code" })).not.toBeVisible();
});

test("project detail", async ({ page }) => {
  await page.goto("/visual.html");
  await page.getByRole("button", { name: /3DBenchy Calibration Boat/ }).click();
  await expect(page.getByRole("heading", { name: "3DBenchy Calibration Boat" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Photo Room" })).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("project-detail.png");
});

test("project detail opens Photo Room directly", async ({ page }) => {
  await page.goto("/visual.html");
  await page.getByRole("button", { name: /3DBenchy Calibration Boat/ }).click();
  await page.getByRole("button", { name: "Photo Room" }).click();
  await expect(page.getByText("PHOTO ROOM", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Set the scene" })).toBeVisible();
  await expect(page.getByText("Preparing 3D model…")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Format", exact: true })).toBeVisible();
});

test("Desktop-rendered plate objects can be inspected", async ({ page }) => {
  await page.goto("/visual.html");
  await page.getByRole("button", { name: /3DBenchy Calibration Boat/ }).click();
  await page.getByRole("button", { name: "View in 3D" }).click();
  await expect(page.getByText("Preparing 3D model…")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open object list" })).toContainText("1 object");
  await page.locator(".fullscreen-viewer canvas").click();
  await expect(page.getByText("OBJECT 1 OF 1")).toBeVisible();
  await page.getByRole("button", { name: "Clear object selection" }).click();
  await page.getByRole("button", { name: "Open object list" }).click();
  await expect(page.getByText("PLATE OBJECTS")).toBeVisible();
  await page.getByRole("button", { name: /3DBenchy/ }).click();
  await expect(page.getByText("OBJECT 1 OF 1")).toBeVisible();
  await page.getByRole("button", { name: "Inspect alone" }).click();
  await expect(page.getByRole("button", { name: "Show all" })).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("project-viewer-object-isolated.png");
});

test("long models fit in portrait and stay clear of the inspector after rotation", async ({ page }) => {
  await page.goto("/visual.html");
  await page.getByRole("button", { name: /NASA ISS Ratchet Wrench/ }).click();
  await page.getByRole("button", { name: "View in 3D" }).click();
  await page.getByRole("button", { name: "Open object list" }).waitFor();
  await settle(page);
  await expect(page).toHaveScreenshot("project-viewer-wrench.png");
  await page.getByRole("button", { name: "Open object list" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /NASA ISS Wrench/ }).click();
  await page.getByRole("button", { name: "Inspect alone" }).click();
  for (const viewport of [{ width: 320, height: 568 }, { width: 667, height: 320 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(async () => {
      const canvas = await page.locator(".fullscreen-viewer canvas").boundingBox();
      const panel = await page.locator(".project-object-inspector").boundingBox();
      return !!canvas && !!panel && canvas.width > 0 && canvas.height > 0 &&
        (canvas.y + canvas.height <= panel.y + 1 || canvas.x + canvas.width <= panel.x + 1);
    }).toBe(true);
    await expect(page.getByRole("button", { name: "Show all" })).toBeInViewport();
  }
});

test("cached previews survive detail navigation and failed revalidation", async ({ page }) => {
  await page.goto("/visual.html?media=fail-after-first");
  const libraryImages = page.locator(".project-grid .project-image > img");
  await expect(libraryImages).toHaveCount(4);
  await expect(libraryImages.first()).toBeVisible();

  await page.getByRole("button", { name: /3DBenchy Calibration Boat/ }).click();
  await expect(page.getByRole("heading", { name: "3DBenchy Calibration Boat" })).toBeVisible();
  await expect(page.locator(".detail-stage .project-image > img")).toBeVisible();
  await expect(page.getByText("No preview available")).toHaveCount(0);

  await page.getByRole("button", { name: "Back to library" }).click();
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await expect(libraryImages).toHaveCount(4);
  await expect(libraryImages.first()).toBeVisible();
  await expect(page.getByText("No preview")).toHaveCount(0);
});

test("project detail explains a missing preview", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/visual.html?media=missing");
  await page.getByRole("button", { name: /3DBenchy Calibration Boat/ }).click();
  await expect(page.getByText("No preview available")).toBeVisible();
  await expect(page.getByText("Open the 3D viewer to explore this file")).toBeVisible();
  await expect(page.getByRole("button", { name: "View in 3D" })).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("project-detail-missing-preview.png");
});

test("capture mode has an unmistakable selected state", async ({ page }) => {
  await page.goto("/visual.html");
  await page.getByRole("button", { name: "Capture" }).click();
  await expect(page.getByText("WORKSHOP CAPTURE")).toHaveCount(0);
  await expect(page.locator(".mobile-header .brand")).toHaveCount(0);
  const photo = page.getByRole("tab", { name: "Photo" });
  const file = page.getByRole("tab", { name: "3D file" });
  await expect(photo).toHaveAttribute("aria-selected", "true");
  await expect(photo).toHaveClass(/is-active/);
  await file.click();
  await expect(file).toHaveAttribute("aria-selected", "true");
  await expect(file).toHaveClass(/is-active/);
  await expect(photo).toHaveAttribute("aria-selected", "false");
  await settle(page);
  await expect(page).toHaveScreenshot("capture-file-selected.png");
});

test("local 3D preview stays on device until save", async ({ page }) => {
  await page.goto("/visual.html?screen=local-stl");
  await expect(page.getByRole("heading", { name: "3DBenchy" })).toBeVisible();
  await expect(page.getByText("60 mm × 31 mm × 48 mm")).toBeVisible();
  await expect(page.getByText("Nothing is uploaded until you tap Save to Volum.")).toBeVisible();
  await expect(page.getByText("Opening 3D viewer…")).toHaveCount(0);
  await expect(page.getByText("Preparing 3D model…")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open object list" })).toContainText("1 object");
  await settle(page);
  await expect(page).toHaveScreenshot("local-stl-preview.png");

  await page.locator(".local-stl-stage canvas").click({ position: { x: 165, y: 210 } });
  await expect(page.getByText("OBJECT 1 OF 1")).toBeVisible();
  await page.getByRole("button", { name: "Clear object selection" }).click();

  await page.getByRole("button", { name: "Open object list" }).click();
  await expect(page.getByRole("heading", { name: "Inspect individual objects" })).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("local-stl-objects.png");
  await page.getByRole("button", { name: /Object 1/ }).click();
  await expect(page.getByText("OBJECT 1 OF 1")).toBeVisible();
  await expect(page.getByText("60 mm", { exact: true })).toBeVisible();
  await expect(page.getByText("31 mm", { exact: true })).toBeVisible();
  await expect(page.getByText("48 mm", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Inspect alone" }).click();
  await expect(page.getByRole("button", { name: "Show all" })).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("local-stl-object-isolated.png");
  await page.getByRole("button", { name: "Show all" }).click();

  await page.getByRole("button", { name: "Save to Volum" }).click();
  await expect(page.getByRole("heading", { name: "Choose a destination" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "New project" })).toHaveAttribute("aria-selected", "true");
  await settle(page);
  await expect(page).toHaveScreenshot("local-stl-save.png");
});

test("Photo Room keeps background photos available across undo and redo", async ({ page }) => {
  await page.goto("/visual.html?screen=local-stl");
  await page.getByRole("button", { name: "Open Photo Room" }).click();
  const input = page.locator(".photo-room__hidden-input");
  const background = () => page.locator(".photo-room__stage").evaluate(async (stage) => {
    const url = getComputedStyle(stage).backgroundImage.match(/url\("(.+)"\)/)?.[1];
    if (!url) throw new Error("Missing photo URL");
    const image = new Image();
    image.src = url;
    await image.decode();
    return url;
  });
  await input.setInputFiles("visual-tests/__screenshots__/library.png");
  const first = await background();
  await input.setInputFiles("visual-tests/__screenshots__/local-stl-save.png");
  const second = await background();
  expect(second).not.toBe(first);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await background()).toBe(first);
  await page.getByRole("button", { name: "Redo" }).click();
  expect(await background()).toBe(second);
});

test("local STL opens in Photo Room", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/visual.html?screen=local-stl");
  await page.getByRole("button", { name: "Open Photo Room" }).click();
  await expect(page.getByText("PHOTO ROOM", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Set the scene" })).toBeVisible();
  await expect(page.getByText("Preparing 3D model…")).toHaveCount(0);
  await page.getByRole("button", { name: "Format", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Choose a format" })).toBeVisible();
  await page.getByRole("button", { name: /Reel \/ Story/ }).click();
  const reelCanvas = page.locator(".photo-room__model canvas");
  const readRenderedBounds = () => reelCanvas.evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (!gl) return null;
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let minX = canvas.width;
    let maxX = -1;
    for (let pixel = 0; pixel < canvas.width * canvas.height; pixel += 1) {
      if (pixels[pixel * 4 + 3] < 8) continue;
      const x = pixel % canvas.width;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    }
    return maxX < 0 ? null : { minX, maxX, width: canvas.width };
  });
  await expect.poll(readRenderedBounds).not.toBeNull();
  const renderedBounds = await readRenderedBounds();
  expect(renderedBounds).not.toBeNull();
  expect(renderedBounds!.minX).toBeGreaterThan(renderedBounds!.width * 0.02);
  expect(renderedBounds!.maxX).toBeLessThan(renderedBounds!.width * 0.98);
  await page.getByRole("button", { name: "Model", exact: true }).click();
  await expect(page.getByRole("button", { name: "Turntable" })).toHaveClass(/is-active/);
  const constrainedRotation = page.getByRole("slider", { name: "Rotate model horizontally" });
  await constrainedRotation.press("ArrowRight");
  await expect(page.getByRole("slider", { name: "Model turn angle" })).toHaveValue("5");
  await page.getByRole("button", { name: "Free", exact: true }).click();
  const freeRotation = page.getByRole("slider", { name: "Rotate model freely" });
  await freeRotation.press("ArrowDown");
  await expect(page.getByRole("slider", { name: "Model tilt angle" })).toHaveValue("5");
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByRole("button", { name: "Add text" }).click();
  const text = page.locator(".photo-room__text");
  await expect(text).toContainText("Your text");
  const rotateHandle = page.getByRole("button", { name: "Rotate text" });
  const resizeHandle = page.getByRole("button", { name: "Resize text" });
  await expect(rotateHandle).toBeVisible();
  await expect(resizeHandle).toBeVisible();
  const stageBounds = await page.locator(".photo-room__stage").boundingBox();
  const rotateBounds = await rotateHandle.boundingBox();
  expect(stageBounds).not.toBeNull();
  expect(rotateBounds).not.toBeNull();
  const textCenter = { x: stageBounds!.x + stageBounds!.width * 0.5, y: stageBounds!.y + stageBounds!.height * 0.16 };
  await page.mouse.move(rotateBounds!.x + rotateBounds!.width / 2, rotateBounds!.y + rotateBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(textCenter.x + 60, textCenter.y, { steps: 4 });
  await page.mouse.up();
  expect(Math.abs(Number(await page.getByRole("slider", { name: "Text angle" }).inputValue()))).toBeGreaterThan(70);
  const resizeBounds = await resizeHandle.boundingBox();
  expect(resizeBounds).not.toBeNull();
  const resizeCenter = { x: resizeBounds!.x + resizeBounds!.width / 2, y: resizeBounds!.y + resizeBounds!.height / 2 };
  const resizeVector = { x: resizeCenter.x - textCenter.x, y: resizeCenter.y - textCenter.y };
  const resizeLength = Math.hypot(resizeVector.x, resizeVector.y);
  await page.mouse.move(resizeCenter.x, resizeCenter.y);
  await page.mouse.down();
  await page.mouse.move(resizeCenter.x + resizeVector.x / resizeLength * 50, resizeCenter.y + resizeVector.y / resizeLength * 50, { steps: 4 });
  await page.mouse.up();
  expect(Number(await page.getByRole("slider", { name: "Text size" }).inputValue())).toBeGreaterThan(100);
  await page.getByRole("button", { name: "Glow", exact: true }).click();
  await expect(text).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.getByRole("slider", { name: "Text angle" }).fill("27");
  await expect(page.getByRole("slider", { name: "Text angle" })).toHaveValue("27");
  await text.dblclick();
  await expect(page.getByRole("textbox", { name: "Text content" })).toBeFocused();
  await page.getByRole("button", { name: "Motion", exact: true }).click();
  await expect(page.getByRole("button", { name: /Spin/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Flip/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Roll/ })).toBeVisible();
  await page.getByRole("button", { name: /Tumble/ }).click();
  await expect(page.getByRole("option", { name: "Forward" })).toBeAttached();
  await expect(page.getByRole("option", { name: "Reverse" })).toBeAttached();
  await page.getByRole("button", { name: "Preview tumble" }).click();
  await expect(page.locator(".photo-room__animation-badge")).toContainText("Tumble");
  await page.getByRole("button", { name: "Stop preview" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByText("Tumble video", { exact: true })).toBeVisible();
  await expect(page.getByText("Silent H.264 MP4", { exact: true })).toBeVisible();
  await expect(page.getByText("1080 × 1920", { exact: true })).toBeVisible();
  await expect(page.locator(".photo-room__text-handle, .photo-room__safe-zone")).toHaveCount(0);
  const exportBounds = await page.locator(".photo-room__stage").boundingBox();
  expect(exportBounds!.width / exportBounds!.height).toBeCloseTo(9 / 16, 3);
  await expect(reelCanvas).toHaveJSProperty("width", 1080);
  await expect(reelCanvas).toHaveJSProperty("height", 1920);
  await settle(page);
  await expect(page).toHaveScreenshot("photo-room-export.png");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data: ShareData) => {
        const file = data.files?.[0];
        if (!file) throw new Error("The share payload did not contain a file.");
        const bytes = new Uint8Array(await file.arrayBuffer());
        document.documentElement.dataset.sharedName = file.name;
        document.documentElement.dataset.sharedType = file.type;
        document.documentElement.dataset.sharedSize = String(file.size);
        document.documentElement.dataset.sharedSignature = String.fromCharCode(...bytes.slice(4, 8));
        if (file.type === "image/jpeg") {
          const bitmap = await createImageBitmap(file);
          const canvas = document.createElement("canvas");
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const context = canvas.getContext("2d")!;
          context.drawImage(bitmap, 0, 0);
          bitmap.close();
          const left = context.getImageData(5, 5, 1, 1).data;
          const right = context.getImageData(canvas.width - 6, 5, 1, 1).data;
          document.documentElement.dataset.photoSize = `${canvas.width}x${canvas.height}`;
          document.documentElement.dataset.gradient = left[1] > right[1] ? "light-left" : "light-right";
        }
      },
    });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
  });
  await page.getByRole("button", { name: "Share photo" }).click();
  await expect(page.getByText(/3DBenchy-story\.jpg/)).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-photo-size", "1080x1920");
  await expect(page.locator("html")).toHaveAttribute("data-gradient", "light-left");
  await expect(page.getByRole("button", { name: "Share again" })).toBeVisible();
  await page.getByRole("button", { name: "Render MP4" }).click();
  await expect(page.getByText("3DBenchy-story.mp4", { exact: true })).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-shared-name", "3DBenchy-story.mp4");
  await expect(page.locator("html")).toHaveAttribute("data-shared-type", "video/mp4");
  await expect(page.locator("html")).toHaveAttribute("data-shared-signature", "ftyp");
  await expect.poll(() => page.locator("html").getAttribute("data-shared-size").then(Number)).toBeGreaterThan(0);
});

test("collections header has no redundant branding", async ({ page }) => {
  await page.goto("/visual.html");
  await page.getByRole("button", { name: "Collections" }).click();
  await expect(page.getByRole("heading", { name: "Collections" })).toBeVisible();
  await expect(page.getByText("ORGANIZE", { exact: true })).toHaveCount(0);
  await expect(page.locator(".mobile-header .brand")).toHaveCount(0);
  await settle(page);
  await expect(page).toHaveScreenshot("collections.png");
});

test("settings tests the connection and shows the app version", async ({ page }) => {
  await page.goto("/visual.html");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".mobile-header .brand")).toHaveCount(0);
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText("Connected to Studio Mac mini")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  await expect(page).toHaveScreenshot("settings-connection.png");

  const version = page.getByText(/^v\d+\.\d+\.\d+ · Protocol 1$/);
  await version.scrollIntoViewIfNeeded();
  await expect(version).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("settings-about.png");
});

test("Catalan settings", async ({ page }) => {
  await page.goto("/visual.html?language=ca");
  await expect(page.getByText("247 projectes")).toBeVisible();
  await page.getByRole("button", { name: "Configuració" }).click();
  await expect(page.getByRole("heading", { name: "Configuració" })).toBeVisible();
  await expect(page.locator(".mobile-settings-card").filter({ hasText: "Idioma" }).locator(".lucide-languages")).toBeVisible();
  await expect(page.getByText("Permisos de l'app", { exact: true })).toBeVisible();
  const cardTitles = await page.locator(".mobile-settings-card strong").allTextContents();
  expect(cardTitles.indexOf("Privat per disseny")).toBeGreaterThan(cardTitles.indexOf("Memòria cau multimèdia recent"));
  expect(cardTitles.indexOf("Pujades de fitxers segures")).toBeGreaterThan(cardTitles.indexOf("Privat per disseny"));
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  await expect(page).toHaveScreenshot("settings-ca.png");
});

test("demo searches, favorites and returning to the same results", async ({ page }) => {
  await page.goto("/visual.html?screen=pairing");
  await page.getByRole("button", { name: "Explore the demo library" }).click();
  const search = page.getByRole("textbox", { name: "Search projects" });
  await search.fill("nasa");
  await expect(page.getByText("1 project", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /NASA ISS/ }).click();
  await expect(page.getByRole("heading", { name: /NASA ISS/ })).toBeVisible();
  await page.getByRole("button", { name: "Back to library" }).click();
  await expect(search).toHaveValue("nasa");
  await expect(page.locator(".project-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.locator(".project-card")).toHaveCount(4);
  await page.getByRole("button", { name: /Voron Stealthburner/ }).click();
  await expect(page.getByRole("heading", { name: /Voron Stealthburner/ })).toBeVisible();
  await page.getByRole("button", { name: "Back to library" }).click();
  await page.getByRole("button", { name: /Workshop upgrades/ }).click();
  await expect(page.locator(".project-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Favorites" }).click();
  await expect(page.locator(".project-card")).toHaveCount(2);
  await expect(page.getByText(/NASA ISS/)).toHaveCount(0);
  await page.getByRole("button", { name: "Capture" }).click();
  await expect(page.getByText("The demo library is read-only.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Take photo" })).toBeDisabled();
});

test("capture cannot upload to a project hidden by a new search", async ({ page }) => {
  await page.goto("/visual.html");
  await page.locator("#nav-upload").click();
  await page.locator(".quick-capture-card input[type=file]").setInputFiles("public/demo/3DBenchy-cover.png");
  const destination = page.getByRole("combobox", { name: "Project" });
  await destination.selectOption("project-benchy");
  const send = page.getByRole("button", { name: "Add photo to project" });
  await expect(send).toBeEnabled();
  await page.getByRole("textbox", { name: "Filter projects" }).fill("NASA");
  await expect(send).toBeDisabled();
  await expect(destination).toHaveValue("");
  await destination.selectOption("project-nasa-wrench");
  await expect(send).toBeEnabled();
});

test("small screens keep project controls separate and restore the library scroll position", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto("/visual.html?language=ca");
  await expect(page.locator(".project-card")).toHaveCount(4);
  await page.evaluate(() => window.scrollTo(0, 100));
  await page.locator(".project-card").first().click();
  await expect(page.locator(".print-profiles")).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const clipped = await page.locator(".print-profiles, .row-actions, .file-list--actions, .detail-section__body")
    .evaluateAll((nodes) => nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.className));
  expect(clipped).toEqual([]);
  const controls = page.locator(".bom-list .row-actions button");
  const first = await controls.nth(0).boundingBox();
  const second = await controls.nth(1).boundingBox();
  expect(first!.x + first!.width).toBeLessThanOrEqual(second!.x);
  await page.locator(".detail-back").click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(100);
  await page.locator("#nav-collections").click();
  await page.locator(".collection-list__edit").first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.setViewportSize({ width: 667, height: 320 });
  await expect(sheet.locator("header button")).toBeInViewport();
  await sheet.locator(".collection-sheet-actions button").last().scrollIntoViewIfNeeded();
  await expect(sheet.locator(".collection-sheet-actions button").last()).toBeInViewport();
});

test("Android Back dismisses only the front layer and falls through at the library root", async ({ page }) => {
  const back = () => page.evaluate(() => window.dispatchEvent(new Event("volum:back", { cancelable: true })));
  await page.goto("/visual.html");
  await page.getByRole("button", { name: /3DBenchy Calibration Boat/ }).click();
  await page.getByRole("button", { name: "Edit tags" }).click();
  await page.locator(".tag-picker__edit").first().click();
  await expect(page.getByRole("dialog")).toHaveCount(2);
  expect(await back()).toBe(false);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "View in 3D" }).click();
  await expect(page.locator(".fullscreen-viewer__back")).toBeVisible();
  expect(await back()).toBe(false);
  await expect(page.locator(".detail-back")).toBeVisible();
  expect(await back()).toBe(false);
  await expect(page.locator(".project-grid")).toBeVisible();
  await page.locator("#nav-settings").click();
  await expect(page.locator("#server-url")).toBeVisible();
  expect(await back()).toBe(false);
  await expect(page.locator("#nav-library")).toHaveAttribute("aria-current", "page");
  expect(await back()).toBe(true);
});

test("read-only Nurb projects, parts and exports appear once in the paired library", async ({ page }) => {
  await page.goto("/visual.html?nurb=1");
  await expect(page.getByText("6 projects")).toBeVisible();
  await expect(page.locator(".project-card")).toHaveCount(6);
  await expect(page.getByText("NASA ISS Ratchet Wrench")).toHaveCount(0);
  await page.getByRole("button", { name: /Gearbox/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Pinion" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.locator("img")).toBeVisible();
  await dialog.getByRole("button", { name: "Plate" }).click();
  await expect(dialog.locator("img")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Filter and sort" }).click();
  await dialog.getByLabel("Tag").selectOption({ label: "Nurb" });
  await dialog.getByRole("button", { name: "Show projects" }).click();
  await expect(page.getByText("3 projects")).toBeVisible();
  await page.getByRole("textbox", { name: "Search projects" }).fill("spring");
  await expect(page.getByText("1 project", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Clips/ }).click();
  await expect(dialog.getByText("No indexed exports yet.")).toBeVisible();
  await dialog.getByLabel("Close").click();
  await page.getByLabel("Clear search").click();
  await page.getByRole("button", { name: /Workshop tools/ }).click();
  await dialog.getByRole("button", { name: /NASA ISS/ }).click();
  await expect(page.getByRole("heading", { name: /NASA ISS/ })).toBeVisible();
  await page.getByRole("button", { name: "Back to library" }).click();
  await expect(page.getByText("3 projects")).toBeVisible();
  await page.getByRole("button", { name: /Workshop upgrades/ }).click();
  await expect(page.getByText("2 projects")).toBeVisible();
  await expect(page.getByText("NASA ISS Ratchet Wrench")).toBeVisible();
  await expect(page.getByText("Workshop tools")).toHaveCount(0);
  await page.locator("#nav-settings").click();
  await expect(page.getByText("4 indexed projects · Connected")).toBeVisible();
});

test("mobile filters are staged, show the matching file format, and reset cleanly", async ({ page }) => {
  await page.goto("/visual.html?screen=pairing");
  await page.getByRole("button", { name: "Explore the demo library" }).click();
  const filters = page.getByRole("button", { name: "Filter and sort" });
  const dialog = page.getByRole("dialog");
  await filters.click();
  await expect(dialog.getByLabel("Tag").locator("option", { hasText: "Nurb" })).toHaveCount(0);
  await dialog.getByLabel("Format").selectOption("3mf");
  await dialog.getByRole("button", { name: "Close filters" }).click();
  await expect(page.getByText("4 projects")).toBeVisible();
  await filters.click();
  await expect(dialog.getByLabel("Format")).toHaveValue("");
  await dialog.getByLabel("Saved search").selectOption("saved-ready");
  await expect(dialog.getByLabel("Host file")).toHaveValue("available");
  await dialog.getByLabel("Format").selectOption("3mf");
  await dialog.getByRole("button", { name: "Show projects" }).click();
  await expect(page.getByText("1 project", { exact: true })).toBeVisible();
  await expect(page.locator(".project-card__format")).toHaveText("3mf");
  await page.locator(".project-card").click();
  await expect(page.locator(".detail-kicker").first()).toContainText("3MF");
  await expect(page.locator(".is-viewer-file")).toContainText(".3mf");
  await page.getByRole("button", { name: "Back to library" }).click();
  await page.getByLabel("Remove filter 3MF").click();
  await expect(page.getByText("4 projects")).toBeVisible();
  await page.getByRole("button", { name: "Remove filter Ready this weekend" }).click();
  await page.getByRole("button", { name: "Recent", exact: true }).click();
  await filters.click();
  await expect(dialog.getByRole("combobox", { name: "Sort", exact: true })).toHaveValue("opened");
  await expect(dialog.getByLabel("Saved search")).toHaveValue("");
  await expect(dialog.getByLabel("Host file")).toHaveValue("");
  await dialog.getByLabel("Host file").selectOption("offline");
  await dialog.getByRole("button", { name: "Show projects" }).click();
  await expect(page.getByText("No projects found")).toBeVisible();
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByText("4 projects")).toBeVisible();
  await expect(page.locator(".active-filters")).toHaveCount(0);
});
