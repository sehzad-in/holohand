# HoloHand brand

![Brand board](../brand/media/brand-board.jpg)

## The idea

HoloHand turns the air in front of your webcam into a touchscreen, and the one gesture everyone learns first is the pinch. The mark is that pinch, seen from the side: the index finger arches over the top, the thumb curls up from below, and the tips never quite touch. The light sits just past the gap. That is the click.

The foil gradient runs along the loop, from mint at the thumb to peach at the index tip, so the colour travels the way a finger does.

## Logo files

All files are in [`brand/logo`](../brand/logo). SVG is the source of truth, and PNGs are in `brand/logo/png`.

| File | Use it on |
| --- | --- |
| `mark.svg` | Dark backgrounds. The default. |
| `mark-on-light.svg` | Light backgrounds (deeper foil, ink dot). |
| `mark-white.svg`, `mark-black.svg` | One-colour uses: print, stamps, embossing, overlays on photos. |
| `lockup.svg`, `lockup-on-light.svg` | Headers, slides, docs. Mark plus wordmark side by side. |
| `lockup-stacked.svg`, `lockup-stacked-on-light.svg` | Square spaces: avatars with room, posters, stickers. |
| `lockup-white.svg`, `lockup-black.svg` | One-colour lockups. |
| `wordmark-pearl.svg`, `wordmark-ink.svg` | Where the mark already appears nearby. |

**Clear space:** keep at least one dot's diameter of empty space around the mark.
**Minimum size:** 16 px for the app tile, 20 px for the bare mark, 96 px wide for the horizontal lockup.

**Don't** close the gap, recolour the dot, rotate or flip the mark, stretch it, add an outline or a drop shadow, or set the wordmark in another typeface or in capitals.

## Name

Write the product name as **HoloHand** in sentences. The wordmark is lowercase **holohand**, and only the wordmark is lowercase.

## Colour

| Name | Hex | Role |
| --- | --- | --- |
| Ink | `#07060c` | Background. Violet-black, never pure black. |
| Night | `#12101c` | Raised surfaces and panels. |
| Pearl | `#f2eff8` | Text and the wordmark on dark. |
| Haze | `#9a94ae` | Secondary text. |
| Mint | `#8ff5e1` | Foil, thumb end. |
| Periwinkle | `#9db2ff` | Foil. |
| Orchid | `#e59cff` | Foil. |
| Peach | `#ffc9a3` | Foil, index end. |

The four foil colours always appear together, as one gradient (mint → periwinkle → orchid → peach). On light backgrounds use the deep foil: `#0a9a86`, `#4a5fe2`, `#9b3acd`, `#d9672f`.

## Type

- **Unbounded** for display and the wordmark. Light 300 for headlines with −3.5% tracking, Medium 500 for the wordmark with −2% tracking.
- **Hanken Grotesk** Regular 400 for body and interface text.

Both are open-source (OFL) and ship with the demo through Fontsource.

## Icons

In [`brand/icons`](../brand/icons):

- `app-icon.ico` (16 to 256 px) and `app-icon-*.png` (16 to 1024 px) for the Windows desktop app, installers and stores. Sizes under 64 px use a simplified tile without glow, so the loop stays crisp.
- `tray-white.ico` and `tray-black.ico` for the system tray on dark and light taskbars. `tray-active*.ico` lights the dot while tracking is on.
- `favicon.svg`, `favicon.ico` and `png/app-icon-180.png` (Apple touch icon) for the web.

## Hero and social images

In [`brand/media`](../brand/media):

- `readme-hero.jpg` (2560×1120): the top of the README.
- `og.jpg` (1200×630): the Open Graph card for the demo site.
- `github-social.jpg` (1280×640): the repository's social preview (Settings → Social preview).

The hero art places the mark inside the ghost of the 21-point hand skeleton that HoloHand actually tracks, with the thumb and index finger drawing the loop.

## Rebuilding

Everything is generated from code in [`tools/brand`](../tools/brand), so a change to the geometry or colours flows to every file:

```bash
pip install fonttools uharfbuzz shapely pillow brotli
pnpm install
pnpm brand
```

The brand is original. It contains no names, logos or assets from any film, comic or game franchise.
