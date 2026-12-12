# Volum website

Static product website and VitePress documentation for Volum. The landing page has no runtime framework or remotely hosted visual assets. The production build uses PostHog product analytics through the same first-party proxy and project as didac.dev; this is separate from the Volum apps and never receives library or model data.

Copy `.env.example` to `.env.local` and provide the shared PostHog project token and ingestion host to enable analytics in production builds. Analytics stay disabled during local development.

## Development

From the repository root:

```bash
npm run website:dev
```

This starts the landing page and documentation together. Open `http://localhost:5173/` for the website or `http://localhost:5173/docs/` for the documentation.

Build the deployable site:

```bash
npm run website:build
```

The combined output is written to `apps/website/dist/`. The landing page is at `/` and the documentation is at `/docs/`.

Run the documentation site by itself with:

```bash
npm run website:docs:dev
```

The docs-only command opens `http://localhost:5173/docs/`. Visiting that server's root redirects to the documentation route.

Public documentation source files live in `apps/website/docs/`. Internal implementation and coverage plans remain in the repository-level `docs/plans/` directory and are not part of the public build.

## Sharing image

The editable 1200 × 630 source is `assets/og-image-source.svg`. Its JPEG export is kept at `public/og-image.jpg` so link preview crawlers always receive a stable, absolute URL.

## Deploying to Vercel

The Vercel project uses `apps/website/` as its root directory. Production deployments can be published from the repository root with:

```bash
npx vercel@latest --prod
```

The canonical site is [volum.didac.dev](https://volum.didac.dev), with [volum-three.vercel.app](https://volum-three.vercel.app) as the Vercel fallback URL.

## Product screenshots

The homepage, documentation, and repository README share `assets/screenshots/library.webp`. Capture it from the Desktop demo library in dark mode at 1200 × 800 with a 2× pixel ratio.

## Release downloads

The production build reads GitHub’s latest published stable release and pins the download buttons to assets that are already available. If GitHub is unreachable or an installer is still being uploaded, the button opens the latest release page. Local development uses the package version and links to the release page. Rebuild the website once all release assets have been published.

## GitHub stars

The build reads the public repository's `stargazers_count` for static hosting. The header refreshes this number through the same-origin `/api/stars` endpoint on Vercel and the Vite development and preview servers. No GitHub token is required. The endpoint caches successful requests for one hour. If GitHub is unavailable the repository link still works and any build-time count remains visible.

## Model previews

The home page uses local WebP renders in `assets/models/`. Dragging a model or using the keyboard loads a single sprite sheet for that model. Benchy and the trefoil use 36 angles in a 6 × 6 grid. The vase repeats every 15 degrees, so six frames in a 3 × 2 grid cover the full turn. Each frame is 480 × 480 pixels.

The orange model uses [Daniel Norée’s #3DBenchy](https://www.3dbenchy.com/) from the [mobile demo](../mobile/public/demo/README.md) under CC0. The fluted vase and trefoil knot are original procedural models.
