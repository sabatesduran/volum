// Keep requests to GitHub server-side, including during local development.
let count = null;
let expires = 0;
let pending;

async function refresh() {
  try {
    const response = await fetch("https://api.github.com/repos/sabatesduran/volum", {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "volum-website" },
      signal: AbortSignal.timeout(2500)
    });
    if (response.ok) {
      const { stargazers_count: stars } = await response.json();
      if (Number.isSafeInteger(stars) && stars >= 0) {
        count = stars;
        expires = Date.now() + 3600_000;
        return;
      }
    }
  } catch {
    // The website also builds offline. Keep the last known count if available.
  }
  expires = Date.now() + 60_000;
}

export async function starCount() {
  if (Date.now() >= expires) {
    pending ??= refresh().finally(() => { pending = undefined; });
    await pending;
  }
  return count;
}

export default async function stars(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    return res.end();
  }
  const stars = await starCount();
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", stars === null
    ? "public, max-age=60"
    : "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400");
  res.end(JSON.stringify({ stars }));
}
