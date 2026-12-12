const releases = "https://github.com/sabatesduran/volum/releases";

export async function publishedRelease() {
  try {
    const response = await fetch("https://api.github.com/repos/sabatesduran/volum/releases/latest", {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "volum-website" },
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return null;
    const { tag_name: tag, assets } = await response.json();
    if (!/^v\d+\.\d+\.\d+$/.test(tag) || !Array.isArray(assets)) return null;
    return { version: tag.slice(1), assets: new Set(assets.map((asset) => asset.name)) };
  } catch {
    return null;
  }
}

// A site deployment can precede the release or run while installers are uploading.
// Pin available downloads to this snapshot so a later tag cannot break the links.
export function releaseHtml(html, release, packageVersion) {
  const version = release?.version ?? packageVersion;
  return html.replaceAll("__VOLUM_VERSION__", version)
    .replaceAll(/https:\/\/github\.com\/sabatesduran\/volum\/releases\/latest\/download\/([\w.-]+)/g,
      (_, name) => release?.assets.has(name) ? releases + "/download/v" + version + "/" + name : releases + "/latest");
}
