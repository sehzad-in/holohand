<div align="center">

<img src="brand/media/readme-hero.jpg" alt="holohand. Your hands are the mouse." width="100%">

**Use your computer with your hand.** HoloHand turns the webcam you already have into a mouse.<br>
Point to move the cursor, pinch to click, make a fist to scroll. Everything runs on your computer.

<a href="https://github.com/sehzad-in/holohand/releases/latest"><img src="brand/media/download-windows.svg" alt="Download HoloHand 1.0 for Windows" width="400"></a>

<sub>Windows 10 and 11 · one file, double-click to install · free and open source (MIT)</sub>

[![MIT license](https://img.shields.io/badge/license-MIT-8ff5e1?style=flat-square)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/sehzad-in/holohand?style=flat-square&color=9db2ff&label=release)](https://github.com/sehzad-in/holohand/releases/latest)
[![Privacy](https://img.shields.io/badge/privacy-100%25%20on--device-e59cff?style=flat-square)](#private-by-design)
[![CI](https://github.com/sehzad-in/holohand/actions/workflows/ci.yml/badge.svg)](https://github.com/sehzad-in/holohand/actions/workflows/ci.yml)

<a href="docs/media/desktop-hero.mp4"><img src="docs/media/desktop-hero.webp" alt="A glowing circle follows a hand across a desktop. A pinch opens Photos from the taskbar, a pinch and move drags a photo into Favourites, a middle-finger pinch opens a right-click menu and a pinch sets the photo as wallpaper. A fist scrolls an article. The hand lowers and nothing happens. A small camera preview shows the tracked hand." width="800"></a>

<sub>Rendered from the app's own code: a synthetic hand is tracked by real MediaPipe, and HoloHand's gesture engine and desktop mapper turn it into the clicks, drags and scrolls you see. The desktop is a mock-up so the film is the same on every machine. [Full-quality 1080p60 MP4](docs/media/desktop-hero.mp4).</sub>

</div>

## Get it

1. **[Download HoloHand-1.0.0.exe](https://github.com/sehzad-in/holohand/releases/latest)** from the latest release.
2. Double-click it. It installs itself in a few seconds (no wizard, no admin prompt) and opens.
3. Windows may say "Windows protected your PC", because the app isn't code-signed yet. Click **More info**, then **Run anyway**.
4. Raise your hand, palm toward the camera. A glowing circle appears where your cursor is.

## What it does

HoloHand 1.0 does three things and tries to do them well: point and click, scroll, and stay out of your way.

| Your hand | What happens |
| --- | --- |
| ✋ Move your open hand | The cursor follows, like a mouse. Slow moves are precise, fast moves go far. Lower your hand and raise it elsewhere to reposition, the way you'd lift a mouse. |
| 🤏 Index + thumb, tap | Left click, exactly where you aimed before your fingers closed. Tap twice to double-click. |
| 🤏 Index + thumb, hold and move | Drag: move windows, select text, drop files into folders. |
| 🖖 Middle + thumb, tap | Right click. |
| ✊ Fist, move any direction | Scroll. The page follows your fist. Open your hand to stop. |
| 💤 Resting hand (typing, on the desk, holding a mug) | Nothing at all. |

**Ctrl + Alt + H** pauses or resumes from anywhere. There are two settings: sensitivity, and click sounds on or off. More detail in the [desktop app guide](apps/desktop/README.md).

## Private by design

> **The camera picture never leaves your computer.**

- The hand model is bundled inside the app and runs offline. Frames go from your camera to the model and are thrown away. Nothing is uploaded, recorded or stored.
- No account, no analytics, no telemetry, no auto-updater phoning home.
- Every line is open source under MIT, so you can check all of this yourself in [`apps/desktop`](apps/desktop).

## How it compares

HoloHand is not the first way to control a computer without touching it. These are the closest projects we know of, described from their own pages:

| | **HoloHand 1.0** | [UCL MotionInput 3](https://xip.cs.ucl.ac.uk/product/UCL-MotionInput-3-noncommercial-use) | [Google Project Gameface](https://blog.google/technology/ai/google-project-gameface/) |
| --- | --- | --- | --- |
| What you move | One hand | Hands, head, face, full body, plus speech | Head and face |
| Platforms | Windows | Windows 10/11 | Desktop preview, later Android ([Google](https://developers.googleblog.com/en/project-gameface-launches-on-android/)) |
| License | MIT, open source | Free for non-commercial use under UCL's licence | Open source |
| Focus | A small, calm core: cursor, click, right click, drag, fist scroll, and a hand at rest never acts | A broad toolkit of many input modes for accessibility, gaming and more | Hands-free gaming and accessibility |

<sub>Facts about other projects come from the linked pages as of December 2026. MotionInput does far more than HoloHand; HoloHand's bet is doing less, with a hand that never clicks by accident. Spot a mistake? [Open an issue](https://github.com/sehzad-in/holohand/issues) and we'll fix it.</sub>

---

## For web developers: holohand.js

The same gesture engine also ships as a small JavaScript library that adds hand control to any web page, with no install for your visitors. [**Live demo**](https://sehzad-in.github.io/holohand/) · [**Try it on any site**](https://sehzad-in.github.io/holohand/try.html) · [API docs](docs/API.md)

<a href="https://sehzad-in.github.io/holohand/"><img src="docs/media/hero.webp" alt="On the web demo, a hand grabs a glass panel and flings it, flicks to the next scene, then stretches an iridescent holographic object with two hands." width="640"></a>

### Install in one line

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

### Web gestures

On a web page the gesture set is larger, and the open palm scrolls (on the desktop a fist scrolls, so a relaxed hand never acts).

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

### How it works

1. **See.** [MediaPipe HandLandmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) finds 21 points per hand, on your GPU through WebAssembly and WebGL. It is lazy-loaded, so the 32 KB library costs nothing until the camera is on.
2. **Steady.** A One-Euro filter removes jitter without lag, and a state machine with hysteresis, debounce and a retroactive press point keeps clicks exactly where you aimed, with no false triggers.
3. **Act.** Gestures become `holohand:*` events and ordinary input events. An adaptive active zone maps a small, comfortable hand movement to the whole screen, so you never have to reach.

### Privacy (web library)

> **Your camera feed never leaves your device.**

- Frames go from your camera straight into the hand model running inside the page. Nothing is uploaded, recorded or stored.
- The library has **no analytics, no telemetry, no remote logging**. Read [`packages/holohand/src`](packages/holohand/src): it's small.
- The only network requests download the MediaPipe runtime and model, from jsDelivr and Google by default or from **your own server** with `assetsBase`.
- The camera only turns on after a clear explainer, and `Alt + H` pauses it at any time.
- "Record clip" in the demo encodes video locally in your browser and saves it straight to your downloads.

### Compared with other web hand-tracking libraries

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

### Options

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

### Sound effects (optional)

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

### Performance

- **32 KB** minified / **12.8 KB** gzip for the script-tag build, with zero runtime dependencies.
- MediaPipe runs on the GPU delegate with automatic CPU fallback. Targets 30+ fps on a laptop with a GPU.
- `performance: 'auto'` drops to 480×360 if the machine struggles, keeping 30 fps so gestures never feel late; set `'low'` yourself for older hardware.
- Tracking pauses when the tab is hidden.

### Browser support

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
