<img src="artwork/wordmark/bread-shadow.svg" alt="BREAD" width="220">

# bread.build

[![Live — bread.build](https://img.shields.io/badge/live-bread.build-141c17)](https://bread.build/)
[![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Python 3](https://img.shields.io/badge/Python-3-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare%20Pages-static%20%2B%20worker-F38020?logo=cloudflarepages&logoColor=white)](https://pages.cloudflare.com/)

My personal site and searchable portfolio at **[bread.build](https://bread.build/)**. It opens on a breathing ASCII portrait that crumbles into a live physics pile when you dig into my projects, work history, writing, and interests.

## What's under the hood

- **Breathing ASCII portrait (`/`)** — A GPU canvas built on [Asciify Engine](site/vendor/README.txt) animates a slow breathing loop and subtle glyph drift, paired with a dark/light theme ripple and an ASCII / `BREAD` lettering toggle. Reduced motion and no-JS setups fall back cleanly to static portraits.
- **Click-to-crumble physics (`/explore/`)** — Click Bread to knock loose real glyphs; five clicks collapses the portrait into the explorer (or hit **About me** to jump straight in). Every occupied cell drops through a [Rapier 2D](site/vendor/README.txt) WASM physics worker and renders with PixiJS into an interactive pile you can brush, grab, and fling. Search results pull glyphs back out of the heap to assemble themselves. *(Try searching `bread`.)*
- **Grounded catalog search (`/api/portfolio`)** — All portfolio entries live in [`site/explore/data.mjs`](site/explore/data.mjs) and [`site/explore/profile-facts.mjs`](site/explore/profile-facts.mjs). Suggested topics resolve locally in the browser; open-ended queries hit a Cloudflare Pages Worker (`site/_worker.js`) that can optionally ask TypeSafe's Jev model to pick matching IDs — it never generates or rewrites copy — and falls back to local keyword search when inference is off or unavailable.
- **No-JS & agent-friendly exports** — Every build generates a script-free HTML catalog at `/browse/` plus `/browse/index.md`, `/catalog.json`, and `/llms.txt` from the same records, with stable `/browse/#<id>` citation links and dated X post metric snapshots.
- **Daily GitHub activity graph** — Searching for GitHub or what I'm working on renders a 27-week contribution grid drawn with the portrait's ASCII ramp. Deploys refresh the snapshot automatically via [`scripts/refresh-github-activity.mjs`](scripts/refresh-github-activity.mjs) without committing bot updates back to `main`.

## Where things live

| Path | Purpose |
| --- | --- |
| `site/index.html`, `site/app.js`, root CSS | Landing shell, startup, and theme toggle |
| `site/character-*.mjs`, `site/field-*.mjs` | Portrait breathing, glyph drift, static fallback, and Asciify lifecycle |
| `site/explore/` | Catalog data, search/query planner, Rapier physics worker, PixiJS renderer, IndexedDB pile cache, and result assembly |
| `site/_worker.js`, `_routes.json`, `_headers`, `_redirects` | Cloudflare Pages `/api/portfolio` routing, CSP/security headers, and redirects |
| [`site/vendor/`](site/vendor/README.txt) | Pinned runtime bundles (Asciify Engine, Rapier 2D + separate WASM, PixiJS) and license files |
| `scripts/` | Static packager, local dev server, vendor rebuild, X/GitHub snapshot scripts, and test suite |

## Run it locally

Requires **Node.js 22+** and **Python 3**. Runtime libraries are pinned and vendored; `esbuild` bundles the app and physics worker at build time.

```sh
npm ci --ignore-scripts
npm run dev
```

The local server listens on `http://127.0.0.1:4173` (override with `PORT`) and serves the same generated `/browse/`, `/catalog.json`, `/llms.txt`, and redirects as production. Paid inference is off by default (`PORTFOLIO_MODEL_ENABLED = "false"` in [`wrangler.toml`](wrangler.toml)); drop TypeSafe credentials into an ignored `.dev.vars` file to test Jev locally, or leave it unset to use local keyword search.

Test, build, and verify the deploy payload:

```sh
npm test
npm run build
npm run check
```

- `npm run build` packages `site/` into `.pages-deploy/`, generates `/explore/index.html`, `/browse/`, and Markdown/JSON/`llms.txt` exports, content-addresses the bundled runtime and WASM files, and strips dev-only READMEs.
- `npm run check` validates `.pages-deploy/` for broken local references, JS syntax, headers, and catalog consistency. Always run `npm run build` first.
- `npm run vendor:physics` rebuilds the checked-in Rapier 2D and PixiJS bundles from `package-lock.json`.

## Deployment

- **Pull requests** ([`.github/workflows/pull-request.yml`](.github/workflows/pull-request.yml)) run `npm test`, packaging, and payload checks for both preview (`noindex`) and production (`SITE_INDEXABLE=true`) builds.
- **Production** ([`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)) runs on pushes to `main` and daily at `06:17 UTC` to keep the GitHub activity graph current. It refreshes the snapshot, runs tests and checks, builds with `SITE_INDEXABLE=true`, and deploys `.pages-deploy/` to Cloudflare Pages.

## Licenses & assets

Third-party runtime libraries, icons, and fonts keep their original licenses (bundled in [`site/vendor/`](site/vendor/README.txt) and `site/assets/`). Organization marks in [`site/assets/organizations/`](site/assets/organizations/README.md) belong to their respective organizations. Personal copy, character artwork, and demo media are not relicensed for reuse.
