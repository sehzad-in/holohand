# Status

_Last updated 14 December 2026. Version 0.1.0, not yet released._

**Nothing has been published, pushed, deployed or posted.** Everything below is committed on the local branch only.

## What's done

| Area | State | How it was checked |
| --- | --- | --- |
| Library (`packages/holohand`) | Done | Vitest, Playwright, typecheck, size budget |
| Gestures: pinch click, pinch drag, palm scroll, swipe L/R/U/D, point cursor, fist, open palm, two-hand scale + rotate | Done | Each has a Vitest fixture test and a Playwright test on real MediaPipe |
| API: `start / stop / toggle / on / feed / setOptions / getState`, `holohand:*` DOM events, synthetic pointer/mouse/wheel/key events | Done | Playwright asserts real `click`, `pointer*`, `wheel`, `keydown` reach the page |
| Hologram cursor, camera preview with skeleton, coach hints, privacy explainer, badge | Done | Playwright + screenshots reviewed |
| Mouse/keyboard fallback, `Alt+H` toggle, `prefers-reduced-motion` | Done | `e2e/tests/fallback.spec.ts` |
| Performance modes (`auto`, `quality`, `balanced`, `low`), GPU delegate with CPU fallback | Done | CPU path covered by every e2e run; GPU path exercised but only at software-rendered speed here |
| Cinematic demo (`apps/demo`): glass panels, particles, grab panels, swipe scenes, two-hand 3D core | Done | `demo.spec.ts` showreel test drives it with a synthetic hand |
| Record clip (MP4 preferred, WebM fallback) with "Made with HoloHand" badge, on by default, switchable off | Done | `demo.spec.ts` downloads a real clip and checks its size |
| Try page + bookmarklet + sample pages | Done | `demo.spec.ts`: hands scroll a sample in an iframe; bookmarklet injects into a page with no HoloHand |
| README landing page, hero GIF/MP4, OG image | Done | Media generated from the real demo by `pnpm media` |
| Docs: API, architecture, contributing, code of conduct, security, changelog, issue/PR templates, CI workflow | Done | Reviewed |
| 10 good first issues, repo description + topics | Drafted | `docs/GOOD_FIRST_ISSUES.md`, `docs/REPO.md` |
| Marketing kit: 10 reels, Show HN, Product Hunt, X thread, 3 Reddit posts, 14-day calendar, blow-up checklist | Drafted | `marketing/` |
| Vercel config | Ready, not deployed | `vercel.json`; `pnpm build` passes from a clean root |
| npm package | Ready, not published | `npm pack --dry-run`: 19 files, 138 kB tarball, README + LICENSE included. The name `holohand` was free on npm when checked. |

## Test results (last run, 14 Dec 2026)

- **Vitest: 22 / 22 passed.** One-Euro filter (4), feature extraction (5), gesture engine (13). The engine tests replay real MediaPipe landmark recordings for each gesture, plus noise, hysteresis, debounce, dropouts, mirroring and feature toggles.
- **Playwright: 15 / 15 passed** in 44 s. Every camera test runs real MediaPipe in Chromium, fed by a procedurally rendered 3D hand through `--use-file-for-fake-video-capture`.
- **Typecheck:** clean for the library and the demo.
- **Size:** `holohand.js` 28.9 KB minified, 11.6 KB gzip, 10.4 KB brotli. Budget is 30 KB.

Commands:

```bash
pnpm install
pnpm build        # library + demo
pnpm test         # Vitest
pnpm e2e          # Playwright (renders fake-webcam videos on first run)
pnpm typecheck
node packages/holohand/scripts/size.mjs
pnpm media        # regenerate hero.gif, hero.mp4, og.png
```

## Known limits

- **Not yet tried with a real webcam and a real hand.** This sandbox has no camera, so all tracking tests use the synthetic hand. Thresholds were tuned on it and on recorded landmarks. Expect to fine-tune `pinchEnter`, swipe speed and the active zone after 10 minutes with a real hand in normal light. This is the first thing to do before launch.
- **Frame rate numbers here are not representative.** Headless Chromium with software WebGL runs the model at about 14 fps on CPU and 3 fps on the "GPU" path. Real laptops with a GPU should be far faster, but that is unmeasured. The README says "targets 30+ fps"; measure it on your laptop before quoting a number in posts.
- **Browsers:** only Chromium is tested automatically. Firefox, Safari and Edge are expected to work (standard APIs only) but are unverified.
- **Synthetic events are untrusted.** Pages that check `event.isTrusted`, and actions that browsers reserve for real user gestures (file pickers, fullscreen, some popups, clipboard), won't respond to a pinch.
- **Cross-origin iframes** (embedded videos, payment forms) can't be reached. Same-origin iframes and open shadow roots work.
- **Strict Content-Security-Policy** sites block the bookmarklet. It shows a message saying so.
- **The hero media is from a headless browser** with a synthetic hand; the README caption says so. The frame-rate readouts are hidden in those captures. A real-hand recording would be stronger marketing.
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

Then follow `marketing/launch-calendar.md`.

## Ready to ship

1. `holohand` 0.1.0 npm package (script tag, ESM, UMD, types)
2. Demo site + Try page + bookmarklet, Vercel-ready
3. README landing page with hero GIF/MP4 and OG image
4. Full docs and community files
5. 10 good first issues, repo description and topics
6. Marketing kit: 10 reels, Show HN, Product Hunt, X thread, Reddit x3, 14-day calendar, blow-up checklist

Blocked on you: the real-webcam check, then your go-ahead for push, public repo, deploy, npm publish and posting.
