# Status

_Last updated 14 December 2026. Version 0.1.0, not yet released._

**Nothing has been published, pushed, deployed or posted.** Everything below is committed on the local branch only.

## What's done

| Area | State | How it was checked |
| --- | --- | --- |
| Library (`packages/holohand`) | Done | Vitest, Playwright, typecheck, size budget |
| Gestures: pinch click, pinch drag, palm scroll, swipe L/R/U/D, point cursor, fist, open palm, two-hand scale + rotate | Done | Each has a Vitest fixture test and a Playwright test on real MediaPipe |
| Round 3, after your first real-hand test: per-finger pinches (index click, middle right-click, pinky zoom) at 85% closure, curled-finger pinches, forgiving and dropout-proof flicks, sensitivity, less lag, easier edges, tuning panel | Done, needs your hand | New fixtures `pinch-curled`, `right-click`, `pinky-zoom`, `swipe-lazy` (real MediaPipe on the synthetic hand) in `test/gestures-v2.test.ts`; checked in the browser with the fake webcam |
| API: `start / stop / toggle / on / feed / setOptions / getState`, `holohand:*` DOM events, synthetic pointer/mouse/wheel/key events | Done | Playwright asserts real `click`, `pointer*`, `wheel`, `keydown` reach the page |
| Hologram cursor, camera preview with skeleton, coach hints, privacy explainer, badge | Done | Playwright + screenshots reviewed |
| Mouse/keyboard fallback, `Alt+H` toggle, `prefers-reduced-motion` | Done | `e2e/tests/fallback.spec.ts` |
| Performance modes (`auto`, `quality`, `balanced`, `low`), GPU delegate with CPU fallback | Done | CPU path covered by every e2e run; GPU path exercised but only at software-rendered speed here |
| Cinematic demo (`apps/demo`): glass panels, particles, grab panels, swipe scenes, two-hand 3D core | Done | `demo.spec.ts` showreel test drives it with a synthetic hand |
| Record clip (MP4 preferred, WebM fallback) with "Made with HoloHand" badge, on by default, switchable off | Done | `demo.spec.ts` downloads a real clip and checks its size |
| Try page + bookmarklet + sample pages | Done | `demo.spec.ts`: hands scroll a sample in an iframe; bookmarklet injects into a page with no HoloHand |
| Gesture sound effects add-on (`holohand/sounds`, `holohand-sounds.js`): 10 synthesized sounds, volume, mute, file overrides | Done | `test/sounds.test.ts` (Web Audio stub); demo Settings e2e; not yet heard on real speakers by you |
| Demo Settings menu: Sound effects switch + volume, saved per browser; Record clip includes the sounds | Done | `demo.spec.ts` settings test; screenshots at desktop and phone width |
| GitHub Pages build (`BASE=/holohand/`) | Pushed to `gh-pages`, Pages not switched on yet | Built and served under `/holohand/` locally; real MediaPipe tracked a hand, no 404s |
| README landing page, hero GIF/MP4, OG image | Done | Media generated from the real demo by `pnpm media` |
| Docs: API, architecture, contributing, code of conduct, security, changelog, issue/PR templates, CI workflow | Done | Reviewed |
| 10 good first issues, repo description + topics | Drafted | `docs/GOOD_FIRST_ISSUES.md`, `docs/REPO.md` |
| Vercel config | Ready, not deployed | `vercel.json`; `pnpm build` passes from a clean root |
| npm package | Ready, not published | `npm pack --dry-run`: 19 files, 138 kB tarball, README + LICENSE included. The name `holohand` was free on npm when checked. |

## Test results (last run, 14 Dec 2026)

- **Vitest: 22 / 22 passed.** One-Euro filter (4), feature extraction (5), gesture engine (13). The engine tests replay real MediaPipe landmark recordings for each gesture, plus noise, hysteresis, debounce, dropouts, mirroring and feature toggles.
- **Playwright: 15 / 15 passed** in 44 s. Every camera test runs real MediaPipe in Chromium, fed by a procedurally rendered 3D hand through `--use-file-for-fake-video-capture`.
- **Typecheck:** clean for the library and the demo.
- **Size:** `holohand.js` 31.9 KB minified, 12.7 KB gzip, 11.5 KB brotli. Budget is 32 KB (raised from 30 KB for per-finger gestures).

Commands:

```bash
pnpm install
pnpm build        # library + demo
pnpm test         # Vitest
pnpm e2e          # Playwright (renders fake-webcam videos on first run)
pnpm typecheck
node packages/holohand/scripts/size.mjs
pnpm media        # render hero.mp4 (1080p60), hero.webp (README, 60 fps), hero.gif (small), about 6 min on 4 cores
pnpm brand        # logo, icons, favicon, OG card and README hero from tools/brand (python3 + fonttools uharfbuzz shapely pillow)
```

## Known limits

- **Tuned on one real-hand session (your recording) plus synthetic hands.** Your first test ran at about 13 fps with the demo's 3D scene competing for the GPU; the Light graphics switch and the new frame-rate rules target that, but it is unmeasured on your laptop. Open the Tuning panel (Settings, or add `?debug`) and tell me the numbers you see when a pinch does or doesn't fire.
- **Previously: not yet tried with a real webcam and a real hand.** This sandbox has no camera, so all tracking tests use the synthetic hand. Thresholds were tuned on it and on recorded landmarks. Expect to fine-tune `pinchEnter`, swipe speed and the active zone after 10 minutes with a real hand in normal light. This is the first thing to do before launch.
- **Frame rate numbers here are not representative.** Headless Chromium with software WebGL runs the model at about 14 fps on CPU and 3 fps on the "GPU" path. Real laptops with a GPU should be far faster, but that is unmeasured. The README says "targets 30+ fps"; measure it on your laptop before quoting a number in posts.
- **Browsers:** only Chromium is tested automatically. Firefox, Safari and Edge are expected to work (standard APIs only) but are unverified.
- **Synthetic events are untrusted.** Pages that check `event.isTrusted`, and actions that browsers reserve for real user gestures (file pickers, fullscreen, some popups, clipboard), won't respond to a pinch.
- **Cross-origin iframes** (embedded videos, payment forms) can't be reached. Same-origin iframes and open shadow roots work.
- **Strict Content-Security-Policy** sites block the bookmarklet. It shows a message saying so.
- **Sounds are synthesized, and tuned by numbers, not ears.** This sandbox has no speakers. Levels were checked (no clipping, peaks measured), but listen on real speakers and say which ones to change. Any sound can be swapped for a CC0 file with the `files` option.
- **The hero film is rendered, not filmed.** `tools/make-film.mjs` tracks a synthetic hand with real MediaPipe, then renders the unmodified demo frame by frame under a virtual 60 fps clock. The README caption says so. A clip of a real hand would be stronger marketing.
- **Placeholders until launch:** `https://holohand.vercel.app` (live demo) and the jsDelivr snippet (needs `npm publish`). Replace the domain everywhere if Vercel assigns a different one.

## Launch commands (run only after your go-ahead)

```bash
# 0. Real-hand check (10 minutes, local)
pnpm install && pnpm --filter demo dev     # open the printed URL, allow the camera

# 1. Push the code
git push -u origin claude/project-thread-1aucu1    # then open a PR into main and merge

# 2. Make the repo public and apply metadata (docs/REPO.md)
gh api -X PATCH repos/sehzad-in/holohand -f private=false \
  -f description="Control any webpage with your hands. Pinch to click, palm to scroll, flick to swipe. One script tag, 100% on-device hand tracking (MediaPipe). MIT."
gh api -X PUT repos/sehzad-in/holohand/topics \
  -f 'names[]=hand-tracking' -f 'names[]=gesture-recognition' -f 'names[]=mediapipe' -f 'names[]=webcam' -f 'names[]=computer-vision' -f 'names[]=touchless' -f 'names[]=accessibility' -f 'names[]=javascript' -f 'names[]=typescript' -f 'names[]=web' -f 'names[]=bookmarklet' -f 'names[]=threejs' -f 'names[]=hci' -f 'names[]=privacy' -f 'names[]=on-device-ml' -f 'names[]=gestures' -f 'names[]=hologram' -f 'names[]=no-dependencies'

# 3. Deploy the demo
npx vercel link && npx vercel --prod      # uses vercel.json; output apps/demo/dist

# 4. Publish to npm
cd packages/holohand && pnpm build && npm publish --access public

# 5. Open the good first issues (titles and bodies in docs/GOOD_FIRST_ISSUES.md)
```

Then follow your launch calendar.

## Ready to ship

1. `holohand` 0.1.0 npm package (script tag, ESM, UMD, types)
2. Demo site + Try page + bookmarklet, Vercel-ready
3. README landing page with hero GIF/MP4 and OG image
4. Full docs and community files
5. 10 good first issues, repo description and topics

Blocked on you: the real-webcam check, then your go-ahead for push, public repo, deploy, npm publish and posting.
