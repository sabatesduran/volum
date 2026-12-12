import { defineConfig, type PreviewServer, type ViteDevServer } from "vite";
import { publishedRelease, releaseHtml } from "./scripts/published-release.js";
import stars, { starCount } from "./api/stars.js";
import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";

const packageMetadata = JSON.parse(readFileSync(fileURLToPath(new URL("./package.json", import.meta.url)), "utf8"));

function serveStars(server: ViteDevServer | PreviewServer) {
  server.middlewares.use("/api/stars", stars);
}

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  base: "./",
  plugins: [{
    name: "volum-metadata",
    configureServer: serveStars,
    configurePreviewServer: serveStars,
    transformIndexHtml: {
      order: "pre",
      async handler(html, context) {
        if (context.server) return releaseHtml(html, null, packageMetadata.version).replaceAll("__GITHUB_STARS__", "");
        const [snapshot, release] = await Promise.all([starCount(), publishedRelease()]);
        return releaseHtml(html, release, packageMetadata.version)
          .replaceAll("__GITHUB_STARS__", String(snapshot ?? ""));
      }
    }
  }],
  server: {
    proxy: {
      "/docs": {
        target: "http://127.0.0.1:5174",
        changeOrigin: false,
        ws: true
      }
    }
  },
  preview: {
    proxy: {}
  },
  build: {
    assetsInlineLimit: 0,
    outDir: fileURLToPath(new URL("./dist", import.meta.url)),
    emptyOutDir: true
  }
});
