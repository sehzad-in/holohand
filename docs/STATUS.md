# Status

_Version 0.1.0, pre-release. Last updated 14 December 2026._

HoloHand works end to end and is tuned from real-hand testing, but it has not had a public release yet: the npm package and a Windows installer download are coming. The live demo runs at **[sehzad-in.github.io/holohand](https://sehzad-in.github.io/holohand/)**.

## What works

| Area | State |
| --- | --- |
| Library (`packages/holohand`): cursor, per-finger pinches (click, right click, pinky zoom), drag, palm scroll, flicks, fist, two-hand scale and rotate | Working, covered by unit and end-to-end tests |
| Synthetic pointer, mouse, wheel and key events, so existing sites work with zero code | Working |
| Privacy explainer, mouse and keyboard fallback, `Alt+H` toggle, `prefers-reduced-motion` | Working |
| Optional sound effects add-on (`holohand/sounds`) | Working |
| Demo site, Try page, bookmarklet, Record clip | Working |
| Windows desktop app (`apps/desktop`): moves the real cursor, clicks, scrolls with a fist, zooms, flicks | Preview. CI builds the installer and smoke-tests input on Windows |
| npm package | Ready, not published yet |

## How it's tested

- **Vitest** replays recorded MediaPipe landmark sequences through the gesture engine, plus noise, hysteresis, debounce and dropout cases.
- **Playwright** runs real MediaPipe in Chromium fed by a procedurally rendered 3D hand through `--use-file-for-fake-video-capture`, for the web demo and for the desktop app (Electron).
- CI runs typecheck, unit tests, the size budget and the end-to-end suite on every push. The desktop workflow builds the Windows installer.

## Known limits

- **Browsers:** Chrome and Edge are tested automatically. Firefox and Safari should work (standard APIs only) but are not yet verified.
- **Frame rate** depends on your GPU. Targets 30+ fps on a laptop with a GPU; `performance: 'low'` helps older machines.
- **Synthetic events are untrusted.** Pages that check `event.isTrusted`, and actions browsers reserve for real user gestures (file pickers, fullscreen, some popups, clipboard), won't respond to a pinch.
- **Cross-origin iframes** (embedded videos, payment forms) can't be reached. Same-origin iframes and open shadow roots work.
- **Strict Content-Security-Policy** sites block the bookmarklet. It says so when that happens.
- **The README film is rendered, not filmed:** a synthetic hand tracked by real MediaPipe drives the unmodified demo under a virtual 60 fps clock.
- **Desktop app:** Windows only for now, and the installer is not code-signed yet, so Windows SmartScreen will warn on first run.

## Run it locally

```bash
pnpm install
pnpm build        # library + demo
pnpm --filter demo dev     # open the printed URL and allow the camera
pnpm test         # unit tests
pnpm e2e          # end-to-end tests (renders fake-webcam videos on first run)
pnpm typecheck
pnpm size         # script-tag size budget
```
