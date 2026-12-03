#!/usr/bin/env python3
"""Package the checked-in site as the exact static Cloudflare Pages payload."""

from pathlib import Path
import argparse
import hashlib
import os
from indexing_policy import apply_indexing, PRODUCTION_URL
import re
import shutil
import subprocess

argparse.ArgumentParser(description=__doc__).parse_args()
INDEXABLE = os.environ.get("SITE_INDEXABLE") == "true"
SITE_URL = os.environ.get("SITE_URL", PRODUCTION_URL)
if INDEXABLE and (SITE_URL != PRODUCTION_URL or os.environ.get("CF_PAGES_BRANCH", "main") != "main"):
    raise SystemExit("Indexing requires the bread.build production origin and main branch")

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "site"
DESTINATION = ROOT / ".pages-deploy"

if DESTINATION.exists():
    shutil.rmtree(DESTINATION)

shutil.copytree(
    SOURCE,
    DESTINATION,
    ignore=shutil.ignore_patterns("README.md", "README.txt", ".DS_Store"),
)

# A direct visit and a landing transition use the same shell and runtime.
shutil.copy2(SOURCE / "index.html", DESTINATION / "explore/index.html")
# Preserve no-JavaScript browsing without retaining a second hand-edited catalog.
(DESTINATION / "browse").mkdir()
with (DESTINATION / "browse/index.html").open("w") as page:
    subprocess.run(["node", str(ROOT / "scripts/render-static-portfolio.mjs")], stdout=page, check=True)

subprocess.run(["node", str(ROOT / "scripts/agent-content.mjs"), str(DESTINATION)], check=True)
apply_indexing(DESTINATION, indexable=INDEXABLE, site_url=SITE_URL)

# Deployed pile keys also include every input that can change material or its
# physical interpretation, so independent portrait updates invalidate old piles.
pile_inputs = [
    "character-artwork.mjs", "character-sprites.mjs", "character-breathing.mjs",
    "character-still.mjs", "field-background.mjs", "field-config.mjs",
    "character-arrival.mjs", "assets/character/landing/desktop.png", "assets/character/landing/phone.png", "assets/character/landing/portrait.webp",
    "explore/glyph-capture.mjs", "explore/glyph-renderer.mjs", "explore/glyph-pile.mjs",
    "explore/physics-core.mjs", "explore/physics-worker.mjs", "explore/pile-cache.mjs",
    "assets/character/v2/base.webp",
] + [str(path.relative_to(DESTINATION)) for pattern in ("*.mjs", "*.wasm") for path in (DESTINATION / "vendor").glob(pattern)]
pile_digest = hashlib.sha256()
for name in sorted(pile_inputs):
    pile_digest.update(name.encode() + b"\0" + (SOURCE / name).read_bytes() + b"\0")
cache_module = DESTINATION / "explore/pile-cache.mjs"
cache_module.write_text(re.sub(
    r"(export const PILE_CACHE_VERSION=')([^']+)(';)",
    lambda match: match[1] + match[2] + "-" + pile_digest.hexdigest()[:12] + match[3],
    cache_module.read_text(), count=1,
))

# The large engines are content addressed; HTML and ordinary modules keep their
# existing revalidation policy so deployments cannot strand stale entry points.
asset_headers = []
for original in sorted((DESTINATION / "vendor").glob("*.wasm")) + sorted((DESTINATION / "vendor").glob("*.mjs")):
    digest = hashlib.sha256(original.read_bytes()).hexdigest()[:12]
    renamed = original.with_name(f"{original.stem}-{digest}{original.suffix}")
    original.rename(renamed)
    for pattern in ("*.mjs", "*.js", "*.html"):
        for module in DESTINATION.rglob(pattern):
            if module.parent == DESTINATION / "vendor" and original.suffix != '.wasm':
                continue
            source = module.read_text()
            updated = source.replace(original.name, renamed.name)
            if updated != source:
                module.write_text(updated)
    mime = "  Content-Type: application/wasm\n" if original.suffix == '.wasm' else ''
    asset_headers.append(f"/{renamed.relative_to(DESTINATION)}\n  Cache-Control: public, max-age=31536000, immutable\n{mime}")
# Pages concatenates duplicate matching headers. Scope revalidation so it
# cannot combine with (and defeat) immutable caching for the hashed engines.
headers_path = DESTINATION / "_headers"
headers = headers_path.read_text().replace("  Cache-Control: no-cache\n", "")
revalidate = [f"{path}\n  Cache-Control: no-cache\n" for path in ("/", "/:file", "/explore/*", "/browse/*", "/assets/*")]
headers_path.write_text(headers + "\n" + "\n".join(revalidate + asset_headers))

subprocess.run(["node", str(ROOT / "scripts/build-runtime.mjs"), str(DESTINATION)], check=True)

required = ("browse/index.md", "catalog.json", "llms.txt", "sitemap.xml", "index.html", "explore/index.html", "browse/index.html", "_worker.js", "_headers", "_redirects")
missing = [name for name in required if not (DESTINATION / name).is_file()]
if missing:
    raise SystemExit(f"Missing required deploy files: {', '.join(missing)}")

count = sum(path.is_file() for path in DESTINATION.rglob("*"))
print(f"Packed {count} static files in {DESTINATION.relative_to(ROOT)}")
