Third-party runtime bundles and licenses:

- asciify-bread-experiment.mjs — Asciify Engine 4.29.0 derivative (MIT, asciify-engine-LICENSE.txt), patched to mount canvases with data-ascii-layer instead of inline style attributes for strict CSP. Upstream: https://github.com/ayangabryl/asciify-engine
- pixi-glyphs-8.22.0.mjs — PixiJS 8.22.0 subset with CSP-safe shaders (MIT, pixi-LICENSE.txt).
- rapier2d-0.21.0.mjs + rapier2d-0.21.0.wasm — @dimforge/rapier2d-compat 0.21.0 (Apache-2.0, rapier-LICENSE.txt), split so the unchanged WASM binary loads externally via scripts/split-rapier-wasm.mjs.

Rebuild PixiJS and Rapier from package-lock.json with:
  npm ci --ignore-scripts && npm run vendor:physics
