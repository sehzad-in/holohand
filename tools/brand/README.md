# Brand generator

Builds every HoloHand brand asset from code. Run `pnpm brand` from the repo root.

| File | What it does |
| --- | --- |
| `brand.py` | The mark's geometry (a teardrop pinch loop with a variable-width stroke) and the colour system. |
| `wordmark.py` | Outlines the wordmark from Unbounded with HarfBuzz shaping. |
| `build.py` | Writes the logo, lockup and icon SVGs, plus HTML sources for the raster images. |
| `hero.py` | Hero and social layouts: aurora, hand skeleton, luminous mark, grain. |
| `render.mjs` | Renders SVG and HTML to PNG with Playwright. `--social <dir>` also renders the social banners. |
| `icons.py` | Packs `.ico` files, converts hero images to JPEG and syncs the demo's favicon, mark and OG card. |
| `board.py`, `board.mjs` | The brand board in `brand/media/brand-board.jpg`. |

Needs Python 3 with `fonttools uharfbuzz shapely pillow brotli`, and the demo's Fontsource packages (`pnpm install`). Override the font paths with `HH_UNBOUNDED` and `HH_HANKEN` if needed.
