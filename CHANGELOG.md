# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Brand identity: the pinch mark, lowercase Unbounded wordmark, lockups, app and tray icons (`.ico`), favicon set, OG card, GitHub social card and README hero, all generated from `tools/brand` (`pnpm brand`). Guide in `docs/BRAND.md`.

### Changed
- Demo and Try page use the new mark, favicon and social card.

## [0.1.0] - 2026-12-14

### Added
- Holographic-foil visual identity: default cursor colour `#8ff5e1`, overlay restyled to match the demo.
- Redesigned demo (aurora backdrop, iridescent core, custom gesture glyphs, mobile layout) and Try page.
- `tools/make-film.mjs`: deterministic 60 fps hero film rendered frame by frame from the real demo.
- `holohand` library: one script tag adds hand control to any page.
- Gestures: pinch (click), pinch-drag, open-palm scroll with inertia, swipe left/right/up/down, point, fist, open palm, two-hand scale and rotate.
- API: `HoloHand.start(options)`, `stop`, `toggle`, `on`, `feed`, `setOptions`, `getState`, plus `holohand:*` DOM CustomEvents.
- Synthetic pointer, mouse, wheel and keyboard events so existing sites work with zero code, including same-origin iframes and open shadow roots.
- One-Euro smoothing, hysteresis + debounce state machine, retroactive press point, adaptive active zone with clutch.
- Hologram cursor with pinch-progress ring, magnetic snapping, ripple and trail; camera preview with skeleton overlay.
- Camera permission explainer, mouse/keyboard fallback, Alt+H toggle, `prefers-reduced-motion` support.
- Performance modes (`auto`, `quality`, `balanced`, `low`) and self-hosting via `assetsBase`.
- Demo site with Three.js hologram scenes and a "Record clip" button that exports a branded MP4/WebM.
- "Try it on any site" page with bookmarklet and sample pages.
- Vitest suite on recorded MediaPipe landmark fixtures; Playwright e2e using Chromium's fake webcam with a procedurally rendered hand.
