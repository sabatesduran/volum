import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { publishedRelease, releaseHtml } from "./published-release.js";

const base = "https://github.com/sabatesduran/volum/releases";
const link = base + "/latest/download/Volum___VOLUM_VERSION___universal.dmg";

test("the download page resolves every installer against one published tag", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const assets = new Set([
    "Volum_1.2.3_universal.dmg",
    "Volum_windows_x86_64_setup.exe",
    "Volum_windows_arm64_setup.exe",
    "Volum_linux_x86_64.AppImage",
    "volum-bin-1.2.3-1-x86_64.pkg.tar.zst",
    "Volum_Companion_1.2.3_android_arm64.apk",
  ]);
  const page = releaseHtml(html, { version: "1.2.3", assets }, "1.3.0");
  assert.ok(page.includes('data-version="1.2.3"'));
  assert.doesNotMatch(page, /__VOLUM_VERSION__|releases\/latest\/download\//);
  for (const asset of assets) assert.ok(page.includes(`href="${base}/download/v1.2.3/${asset}"`), asset);
});

test("a pending release cannot replace published installer links", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({
    tag_name: "v1.2.3",
    assets: [{ name: "Volum_1.2.3_universal.dmg" }],
  }));
  const release = await publishedRelease();
  assert.equal(releaseHtml(link, release, "1.3.0"), base + "/download/v1.2.3/Volum_1.2.3_universal.dmg");
  assert.equal(releaseHtml(link.replace(".dmg", ".apk"), release, "1.3.0"), base + "/latest");
});

test("offline builds and unexpected tags fall back to the release page", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("offline"); });
  assert.equal(releaseHtml(link, await publishedRelease(), "1.3.0"), base + "/latest");
  fetch.mock.mockImplementation(async () => Response.json({ tag_name: "bad-tag", assets: [] }));
  assert.equal(await publishedRelease(), null);
});
