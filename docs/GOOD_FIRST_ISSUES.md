# Good first issues (drafts)

Ready to paste into GitHub. Suggested labels: `good first issue`, plus the one listed.

---

### 1. Add a `holohand:point` cursor style
**Label:** `enhancement` · **Area:** `packages/holohand/src/overlay.ts`

When the pose is `point`, show a slimmer cursor (e.g. a small diamond) so people can tell pointing from a relaxed hand.
**Done when:** the `.c` element gets a `pt` class for the point pose, styled in `CSS`, and the bundle stays under 32 KB (`pnpm size`).

### 2. Let users pick a preview corner by dragging it
**Label:** `enhancement` · **Area:** `overlay.ts`

The preview is fixed to a corner. Let mouse users drag it to another corner, and remember the choice in `localStorage`.
**Done when:** dragging snaps to the nearest corner and survives a reload.

### 3. Left-handed mode toggle in the demo
**Label:** `demo` · **Area:** `apps/demo/src/main.ts`

Two hands are tracked but the cursor follows whichever hand appeared first. Add a "Cursor hand: auto / left / right" chip to the Deck's privacy panel that sets a new engine option `hand`.
**Done when:** the option exists in `EngineOptions`, has a unit test, and the demo chip works.

### 4. Swipe up/down timeline fixture
**Label:** `tests` · **Area:** `e2e/synthetic/timelines.mjs`, `packages/holohand/test`

Only horizontal swipes have fixtures. Add `swipe-vertical`, record it with `pnpm fixtures:landmarks swipe-vertical`, and assert `up` and `down` swipes in `engine.test.ts`.

### 5. Show detection fps vs render fps in the preview chip
**Label:** `enhancement` · **Area:** `overlay.ts`, `index.ts`

The preview shows detection fps only. Add render fps in a `title` tooltip so people can tell a slow model from a slow page.

### 6. Translate the explainer and coach text
**Label:** `i18n` · **Area:** `overlay.ts`, `index.ts`

Add a `strings` option (`{ explainerTitle, enable, notNow, ... }`) with English defaults, so sites can localise HoloHand. Keep the default strings byte-identical.

### 7. Respect `prefers-contrast: more`
**Label:** `accessibility` · **Area:** `overlay.ts`

Thicken the cursor ring and remove the glow when the user prefers more contrast.

### 8. Bookmarklet: show a toast when the page blocks the model download
**Label:** `bug` · **Area:** `apps/demo/src/try.ts`, `index.ts`

On sites whose CSP allows our script but blocks `connect-src` to the asset host, HoloHand shows a generic error. Detect the failed fetch and explain "This site blocks the hand model download".

### 9. `docs/recipes.md`: three copy-paste recipes
**Label:** `docs`

Write short recipes: (a) next/previous slide with swipes in Reveal.js, (b) pinch-to-zoom an image with `holohand:twohand`, (c) pause a video with a fist.

### 10. Reduce GIF size of the hero in `tools/make-film.mjs`
**Label:** `tooling`

The hero GIF is several MB. Try `gifski` if available, cropping, or a shorter loop, and keep it under 3 MB without making it look worse.
