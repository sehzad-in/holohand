<div align="center">

<img src="brand/media/readme-hero.jpg" alt="holohand. Your hands are the mouse." width="100%">

**Control any webpage with your hands.** Pinch to click, open your palm to scroll, flick to swipe, pinch with your pinky to zoom.
One script tag. Runs entirely in your browser. Your camera feed never leaves your device.

[![MIT license](https://img.shields.io/badge/license-MIT-8ff5e1?style=flat-square)](LICENSE)
[![Size](https://img.shields.io/badge/gzip-12.8%20KB-8ff5e1?style=flat-square)](#performance)
[![Dependencies](https://img.shields.io/badge/runtime%20deps-0-8ff5e1?style=flat-square)](packages/holohand/package.json)
[![Privacy](https://img.shields.io/badge/privacy-100%25%20on--device-e59cff?style=flat-square)](#privacy)
[![CI](https://github.com/sehzad-in/holohand/actions/workflows/ci.yml/badge.svg)](https://github.com/sehzad-in/holohand/actions/workflows/ci.yml)

[**Live demo**](https://sehzad-in.github.io/holohand/) · [**Try it on any site**](https://sehzad-in.github.io/holohand/try.html) · [Docs](docs/API.md)

<a href="https://sehzad-in.github.io/holohand/"><img src="docs/media/hero.webp" alt="A hand grabs a glass panel and flings it, flicks to the next scene, then stretches an iridescent holographic object with two hands. A small camera preview shows the tracked hand skeleton." width="800"></a>

<sub>Rendered frame by frame from the real demo at 60 fps: a synthetic hand is tracked by real MediaPipe, and the library, UI and page run unmodified under a virtual 60 fps clock. [Full-quality 1080p60 MP4, with sound](docs/media/hero.mp4).</sub>

</div>

## Install in one line

```html
<script src="https://sehzad-in.github.io/holohand/holohand.js" data-autostart></script>
```

That's it. Visitors get a short privacy explainer, a glowing hologram cursor and a tiny camera preview. Your existing buttons, links, sliders, carousels and scroll areas just work, because HoloHand speaks plain pointer, mouse, wheel and keyboard events.

Prefer npm? The package is not published yet. Until it is, build it from this repo (`pnpm install && pnpm build`, output in `packages/holohand/dist`) and import it:

```js
import HoloHand from 'holohand';

await HoloHand.start({ badge: true });
HoloHand.on('swipe', ({ direction }) => console.log('swiped', direction));
document.addEventListener('holohand:pinch', (e) => console.log('clicked at', e.detail.clientX, e.detail.clientY));
```

No website of your own? Drag the bookmarklet from the [Try page](https://sehzad-in.github.io/holohand/try.html) to your bookmarks bar and use it anywhere.

## Desktop app: control your whole computer

Want your hand to drive every app, not just one web page? [HoloHand for desktop](apps/desktop) is a tray app for Windows that moves the real cursor and clicks, right-clicks, drags, scrolls, zooms and flicks anywhere, using the same on-device gesture engine. Index + thumb clicks, middle + thumb right-clicks, pinky + thumb zooms, a fist scrolls.

The cursor moves like a mouse (slow is precise, fast goes far, lift your hand to reposition), freezes the instant a pinch starts so clicks land where you aimed, and ignores a hand that is typing or resting. One-click setups cover presenting, cooking and workshop use, the couch, and shaky or tired hands (click by holding still). [How the steadiness works](docs/STEADINESS.md).

One difference on purpose: on the desktop a **fist** scrolls and an open hand does nothing, because a relaxed open hand in front of your screen should never act. On a web page the open palm scrolls, as in the table below.

## Gestures

| Gesture | What it does | Event | What the page receives |
| --- | --- | --- | --- |
| ☝️ Move your hand | Moves the hologram cursor | `holohand:move` | `pointermove`, `mouseover`… |
| 🤏 Thumb + index | Click | `holohand:pinch` | `pointerdown` → `pointerup` → `click` |
| 🤏 Thumb + index, move | Drag | `holohand:dragstart` / `drag` / `dragend` | pointer events with `buttons: 1` |
| 🖖 Thumb + middle | Right click | `holohand:rightclick` | button-2 pointer events, `contextmenu` |
| 🤙 Thumb + pinky, raise or lower | Zoom in / out | `holohand:zoom` | `ctrl` + `wheel` (pinch-zoom) |
| ✋ Open palm, move | Scroll, with inertia | `holohand:scroll` | `wheel`, then native scroll |
| 👋 Flick an open hand | Swipe left / right / up / down | `holohand:swipe` | `ArrowLeft` / `ArrowRight`… keys |
| ✊ Fist | Your call (pause, grab, reset) | `holohand:fist` / `fistend` | — |
| 🙌 Pinch with both hands | Scale and rotate | `holohand:twohand` | `ctrl` + `wheel` (pinch-zoom) |

## How it works

1. **See.** [MediaPipe HandLandmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) finds 21 points per hand, on your GPU through WebAssembly and WebGL. It is lazy-loaded, so the 32 KB library costs nothing until the camera is on.
2. **Steady.** A One-Euro filter removes jitter without lag, and a state machine with hysteresis, debounce and a retroactive press point keeps clicks exactly where you aimed, with no false triggers.
3. **Act.** Gestures become `holohand:*` events and ordinary input events. An adaptive active zone maps a small, comfortable hand movement to the whole screen, so you never have to reach.

## Privacy

> **Your camera feed never leaves your device.**

- Frames go from your camera straight into the hand model running inside the page. Nothing is uploaded, recorded or stored.
- The library has **no analytics, no telemetry, no remote logging**. Read [`packages/holohand/src`](packages/holohand/src): it's small.
- The only network requests download the MediaPipe runtime and model, from jsDelivr and Google by default or from **your own server** with `assetsBase`.
- The camera only turns on after a clear explainer, and `Alt + H` pauses it at any time.
- "Record clip" in the demo encodes video locally in your browser and saves it straight to your downloads.

## Compared with other hand-tracking projects

| | **HoloHand** | MediaPipe Hands / Tasks | Handsfree.js | Handtrack.js | Fingerpose |
| --- | --- | --- | --- | --- | --- |
| Hand landmarks | ✅ (via MediaPipe) | ✅ | ✅ | ❌ bounding boxes | uses TF.js handpose |
| Ready-made gestures | ✅ 9 | ❌ | ✅ some via plugins | ❌ | ✅ pose classifier |
| Drives existing sites with zero code | ✅ pointer, wheel, keys | ❌ | partial (scroll plugins) | ❌ | ❌ |
| Hologram cursor + skeleton preview | ✅ | ❌ | partial | ❌ | ❌ |
| Two-hand scale / rotate | ✅ | ❌ | ❌ | ❌ | ❌ |
| Bookmarklet for any site | ✅ | ❌ | ❌ | ❌ | ❌ |
| Camera explainer + mouse fallback | ✅ | ❌ | ❌ | ❌ | ❌ |
| Own code size (min) | **32 KB** (12.8 KB gzip) | n/a | larger, bundles models | larger, bundles TF.js | small |

<sub>Based on each project's public documentation at the time of writing. Spot something out of date? Open an issue and we'll fix it.</sub>

## Options

```js
HoloHand.start({
  preview: 'bottom-right',   // camera preview corner, or false
  cursor: true,              // hologram cursor
  synthetic: true,           // dispatch pointer / wheel / key events
  swipeKeys: true,           // swipes press Arrow keys
  twoHandZoom: true,         // pinky pinch and two-hand stretch send ctrl+wheel
  magnetic: true,            // cursor leans toward small buttons
  explainer: true,           // privacy explainer before the camera starts
  coach: true,               // first-run gesture hints
  badge: false,              // "Made with HoloHand" corner badge
  trail: true,               // cursor trail (off with prefers-reduced-motion)
  performance: 'auto',       // 'quality' | 'balanced' | 'low'
  assetsBase: undefined,     // self-host MediaPipe: '/mediapipe/'
  color: '#8ff5e1',
  engine: { sensitivity: 0.5, pinchAt: 0.85, mirror: true },
});
```

Full reference: [docs/API.md](docs/API.md).

## Sound effects (optional)

A soft, synthesized sound for each gesture: a glass tick when your fingers touch, a bell on click, a magnetic lock on grab, a whoosh that pans with your swipe, a shimmer chord for two-hand zoom. It ships as a separate 5 KB add-on, so the core stays silent and small.

```html
<script src="holohand.js"></script>
<script src="holohand-sounds.js"></script>
<script>
  button.onclick = () => { HoloHand.start(); HoloHand.sounds({ volume: 0.6 }); };
</script>
```

```js
import HoloHand from 'holohand';
import { attachSounds } from 'holohand/sounds';

const sfx = attachSounds(HoloHand, { volume: 0.6 });
sfx.setMuted(true);   // wire this to your own settings toggle
```

Browsers only allow audio after a click or key press, so call it from one (or add `data-autostart` to the sounds script tag and it waits for the first click). Every sound is generated with Web Audio at runtime: no audio files, nothing to download, nothing to license. Prefer your own? Swap any of them for a file: `attachSounds(HoloHand, { files: { click: '/sfx/click.ogg' } })`. The [Kenney](https://kenney.nl/assets/category:Audio) packs are CC0 and work well.

## Performance

- **32 KB** minified / **12.8 KB** gzip for the script-tag build, with zero runtime dependencies.
- MediaPipe runs on the GPU delegate with automatic CPU fallback. Targets 30+ fps on a laptop with a GPU.
- `performance: 'auto'` drops to 480×360 if the machine struggles, keeping 30 fps so gestures never feel late; set `'low'` yourself for older hardware.
- Tracking pauses when the tab is hidden.

## Browser support

Tested in Chrome and Edge. Firefox and Safari (desktop) are expected to work but are not yet tested; reports welcome. Needs a webcam and HTTPS. Without a camera, or if permission is declined, the page keeps working with mouse and keyboard.

## How it's tested

- **Vitest** replays recorded MediaPipe landmark sequences through the gesture engine: clicks, drags, swipes, scrolls, fists, two-hand zoom, plus jitter, hysteresis, debounce and dropout cases.
- **Playwright** runs real MediaPipe in Chromium with `--use-fake-device-for-media-stream` and `--use-file-for-fake-video-capture`. The webcam video is a procedurally rendered 3D hand, scripted per gesture, so every test exercises camera → model → gestures → page events end to end.

```bash
pnpm install && pnpm build
pnpm test   # library unit tests
pnpm e2e    # end-to-end tests with a fake webcam
pnpm --filter holohand-desktop test   # desktop app unit tests
```

## Repo layout

```
packages/holohand   the library (TypeScript, zero deps)
apps/demo           cinematic demo, "Try it on any site" page, sample pages
apps/desktop        Windows tray app that drives the real cursor
e2e                 Playwright tests + synthetic hand renderer
brand               logo, icons and media (regenerate with `pnpm brand`)
tools               film and brand generators
docs                API reference, architecture, brand guide
```

## Contributing

Ideas, bug reports and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [good first issues](docs/GOOD_FIRST_ISSUES.md).

## License

[MIT](LICENSE). MediaPipe is © Google, Apache-2.0. The demo's visuals are original work.
