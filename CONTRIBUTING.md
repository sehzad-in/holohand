# Contributing to HoloHand

Thanks for helping people control the web with their hands. This guide gets you from clone to a passing test run in a few minutes.

## Setup

```bash
pnpm install
pnpm build          # builds the library, then the demo (downloads the hand model once, ~8 MB)
pnpm dev            # demo at http://localhost:5173
```

Requirements: Node 20+, pnpm 10, a webcam for manual testing, and `ffmpeg` on your PATH for e2e video fixtures.

## Repository layout

| Path | What lives there |
| --- | --- |
| `packages/holohand` | The library. `engine.ts` is the pure gesture state machine, `features.ts` the hand-shape math, `index.ts` the browser controller. |
| `apps/demo` | Demo site, "Try it on any site" page and sandbox pages (Vite + Three.js). |
| `e2e` | Playwright tests, the synthetic CG hand renderer and the scripted hand timelines. |
| `marketing` | Launch copy. |
| `docs` | Architecture notes and project status. |

## Tests

```bash
pnpm test           # Vitest: gesture engine on recorded MediaPipe landmark fixtures
pnpm e2e            # Playwright: real MediaPipe on Chromium's fake webcam
```

### How the e2e tests see a hand

`e2e/synthetic/hand-renderer.js` draws a hand from capsules in Three.js. `e2e/synthetic/timelines.mjs` scripts poses over time (pinch, drag, swipe...). `make-videos.mjs` renders them to `.y4m` files, and Chromium plays them as the webcam through `--use-file-for-fake-video-capture`. Real MediaPipe then detects the hand, so the tests cover the whole pipeline.

### Adding a gesture test

1. Add a timeline in `e2e/synthetic/timelines.mjs`.
2. `pnpm fixtures:video <name>` and look at `e2e/.cache/<name>.mp4`.
3. `pnpm fixtures:landmarks <name>` to record a Vitest fixture from real MediaPipe output.
4. Add assertions in `packages/holohand/test/engine.test.ts` and, if it drives the page, an e2e spec.

`node tools/trace-gestures.mjs <video>` (with `node e2e/serve.mjs` running) prints the gesture event log for a video. It is the fastest way to debug thresholds.

## Ground rules

- **Privacy is non-negotiable.** No network calls with camera frames, landmarks or usage data. No analytics in the library.
- **Size budget:** the script-tag build must stay under 30 KB minified (`pnpm size`).
- **No framework dependencies** in `packages/holohand`.
- **Accessibility:** mouse and keyboard must keep working, honour `prefers-reduced-motion`, and keep focus visible.
- **Original visuals only.** No characters, logos, names or assets from films, comics or games.

## Pull requests

- One focused change per PR, with a test where possible.
- Run `pnpm typecheck && pnpm test && pnpm e2e` before pushing.
- Describe how it feels with a real camera if you changed gesture tuning. Tuning changes need before/after notes.
- Use [Conventional Commits](https://www.conventionalcommits.org/) style messages (`feat:`, `fix:`, `docs:`...). Maintainers update `CHANGELOG.md` at release time.

## Releasing (maintainers)

Versions follow [semver](https://semver.org/). Breaking changes to options, event names or event payloads need a major bump after 1.0 (minor while in 0.x).
