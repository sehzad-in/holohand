# HoloHand API

## Loading

**Script tag (global `HoloHand`)**

```html
<script src="https://cdn.jsdelivr.net/npm/holohand@0.1/dist/holohand.js"></script>
<script>HoloHand.start();</script>
```

Add `data-autostart` to start immediately, and `data-options='{"badge":true}'` to pass options as JSON.

**ES module**

```js
import HoloHand, { GestureEngine } from 'holohand';
```

## Methods

| Method | Returns | Description |
| --- | --- | --- |
| `start(options?)` | `Promise<Status>` | Shows the explainer (unless disabled), opens the camera, loads MediaPipe. Resolves with `'running'`, `'fallback'` or `'error'`. Calling it again returns the current status. |
| `stop()` | `void` | Stops the camera, removes the overlay and all listeners. |
| `toggle()` | `Promise<Status>` | Pauses or resumes tracking. Bound to **Alt + H**. |
| `on(type, fn)` | `() => void` | Subscribe to a gesture without DOM events. `type` is an event name below, `'*'` for all, or `'frame'` for raw landmarks. Returns an unsubscribe function. Can be called before `start()`. |
| `feed(hands, t?)` | `void` | Push landmarks from your own tracker (use with `camera: false`). |
| `setOptions(partial)` | `void` | Change options at runtime (e.g. `badge`, `engine` thresholds). |
| `getState()` | `object` | `{ status, fps, delegate, performance, clientX, clientY, hands, pose, pinch, pinching, dragging, scrolling, twoHand }`. |
| `version` | `string` | Library version. |

`Status` is one of `idle`, `explainer`, `loading`, `running`, `paused`, `fallback`, `error`, `stopped`.

## Options

| Option | Default | Description |
| --- | --- | --- |
| `camera` | `true` | Use the webcam. `false` = drive HoloHand with `feed()`. |
| `preview` | `'bottom-right'` | Camera preview with skeleton. A corner name or `false`. |
| `cursor` | `true` | Show the hologram cursor. |
| `synthetic` | `true` | Dispatch pointer/mouse/wheel/key events to the page. |
| `swipeKeys` | `true` | Swipes press `ArrowLeft/Right/Up/Down`. |
| `twoHandZoom` | `true` | Zoom gestures (pinky pinch, two-hand stretch) dispatch `wheel` with `ctrlKey` (pinch-zoom convention). |
| `magnetic` | `true` | Pull the cursor 30% toward the centre of small clickable elements under it. |
| `explainer` | `true` | Privacy explainer before asking for the camera. Skipped if permission is already granted. |
| `coach` | `true` | First-run gesture hints. |
| `badge` | `false` | "Made with HoloHand" corner badge. |
| `trail` | `true` | Cursor light trail. Disabled with `prefers-reduced-motion`. |
| `performance` | `'auto'` | `'quality'` (640×480, up to 60 fps detection), `'balanced'` (640×480 @ 30), `'low'` (480×360 @ 30). `'auto'` starts at quality and drops to low resolution if detection stays under 17 fps for 3 s. |
| `color` | `'#8ff5e1'` | Accent colour for cursor and skeleton. |
| `numHands` | `2` | Hands to track. `1` is a little faster but disables two-hand gestures. |
| `delegate` | GPU then CPU | Force `'CPU'` or `'GPU'`. |
| `assetsBase` | — | Self-host MediaPipe. The folder must contain `vision_bundle.mjs`, `wasm/vision_wasm_internal.{js,wasm}` and `hand_landmarker.task`. |
| `visionUrl`, `wasmBase`, `modelUrl` | CDN | Override individual asset URLs. |
| `engine` | — | Gesture tuning, see below. |

### Engine options

| Option | Default | Meaning |
| --- | --- | --- |
| `mirror` | `true` | Selfie view: moving your hand right moves the cursor right. |
| `sensitivity` | `0.5` | One knob, 0 to 1. Higher fires pinches earlier, needs less hand travel to reach the edges and takes shorter, slower flicks. |
| `pinchAt` / `pinchRelease` | `0.85` / `0.65` | How closed thumb and finger must be (0 to 1, 1 = touching) to start and to end a pinch, before sensitivity. Closure is measured per finger. |
| `fingers` | `{ index: true, middle: true, pinky: true }` | Thumb + index clicks and drags, thumb + middle right-clicks, thumb + pinky zooms. Turn any off. |
| `debounceFrames` | `2` | Frames a pose must hold before it counts. A clearly closed pinch skips it. |
| `dragThreshold` | `0.04` | Screen fraction a pinch must travel to become a drag. |
| `swipeDistance` | `1.0` | Palm lengths of travel for a swipe. |
| `swipeWindow` / `swipeCooldown` | `450` / `600` ms | Time window for the flick, and pause before the next swipe. |
| `scrollGain` | `2.2` | Palm-scroll multiplier. |
| `smoothing` | `{ minCutoff: 1.4, beta: 6 }` | One-Euro filter for the cursor. Lower `minCutoff` = steadier, higher `beta` = snappier. |
| `zone` | `{ adaptive: true, scale: 2.8, recenter: 0.15 }` | Active zone size in palm lengths, and how far it recentres on the hand when it appears. The cursor reaches the screen edges 10% before the hand reaches the zone edges, and pushing past an edge slides the zone. |
| `palmScroll`, `swipe`, `twoHand` | `true` | Turn gesture families off. |

## Events

Every gesture is dispatched as a `CustomEvent` named `holohand:<type>` on the element under the cursor. It bubbles and is `composed`, so you can listen on `document` or `window`. `event.detail` carries the fields below plus `clientX` / `clientY` in viewport pixels.

| Type | Detail | When |
| --- | --- | --- |
| `ready` | `delegate`, `performance` | Camera and model are live. |
| `status` | `status` | Status changed. |
| `fallback` | `reason`: `declined`, `denied`, `unavailable` | Running without a camera. |
| `error` | `message` | Model failed to load or run. |
| `handfound` / `handlost` | | A hand appeared / disappeared (260 ms grace). |
| `move` | `pose`, `pinch` (0–1) | Every tracked frame. |
| `pose` | `pose`, `prev` | Pose changed: `relaxed`, `open`, `point`, `pinch`, `fist`. |
| `pinchstart` / `pinchend` | `finger`: `index`, `middle`, `pinky` | Thumb met a finger / let go. |
| `pinch` | | A completed index pinch without dragging: a click. |
| `rightclick` | | A completed thumb + middle pinch. Dispatches button-2 pointer events and `contextmenu`. |
| `zoomstart` / `zoom` / `zoomend` | `scale`, `delta` (log change since the last event) | Thumb + pinky held: raise the hand to zoom in, lower it to zoom out. The cursor stays put. |
| `dragstart` / `drag` / `dragend` | `dx`, `dy` | Pinch and move. |
| `scroll` | `dx`, `dy` (screen fractions) | Open-palm scroll. |
| `swipe` | `direction`, `velocity` | Fast open-hand flick. |
| `fist` / `fistend` | | Fist closed / opened. |
| `openpalm`, `point` | | Pose entered. |
| `twohandstart` / `twohand` / `twohandend` | `scale`, `rotation` (radians) | Both hands pinching. |
| `performance` | `mode` | Auto performance mode switched. |

## Sound effects

An optional add-on, not part of the core build. Each gesture event plays a sound synthesized with Web Audio; nothing is downloaded.

```js
import { attachSounds } from 'holohand/sounds';   // or <script src="dist/holohand-sounds.js"> then HoloHand.sounds(opts)
const sfx = attachSounds(HoloHand, { volume: 0.6 });
```

Call it from a click or key press: browsers keep audio locked until the first user gesture (if you attach earlier, it unlocks itself on the next one). With `data-autostart` on the sounds script tag it attaches on the first click.

| Option | Default | |
| --- | --- | --- |
| `volume` | `0.6` | Master volume, 0 to 1. |
| `muted` | `false` | Start muted. |
| `only` | all | Play only these sounds, e.g. `['click', 'swipe']`. |
| `files` | | Replace a sound with your own file: `{ click: '/sfx/click.ogg' }`. |

| Sound | Plays on |
| --- | --- |
| `found` / `lost` | `handfound` / `handlost` |
| `press` | `pinchstart` |
| `click` | `pinch` |
| `grab` / `release` | `dragstart` / `dragend` |
| `swipe` | `swipe` (pans left or right with the flick) |
| `stretch` / `unstretch` | `twohandstart` / `twohandend` |
| `fist` | `fist` |

The returned player has `play(name, detail?)`, `setVolume(v)`, `setMuted(m)`, `muted`, `stream()` (a `MediaStream` of the sounds, for recording) and `detach()`. `renderOffline(cues, seconds)` renders timed sounds to an `AudioBuffer`, which is how the README film is scored.

## Elements

- The overlay is a `<holohand-overlay>` element with an open shadow root. Position the toast and coach with CSS custom properties: `holohand-overlay { --hh-toast-top: 80px; --hh-coach-bottom: 90px; }`.
- The clickable element under the cursor gets a `data-holohand-hover` attribute, so you can style hand hover: `button[data-holohand-hover] { ... }`.

## Using the engine directly

The gesture engine is pure and DOM-free, so you can use it with any landmark source (server-side tests, other trackers, recorded data):

```js
import { GestureEngine } from 'holohand/engine';
const engine = new GestureEngine({ aspect: 16 / 9 });
const events = engine.update([{ landmarks }], performance.now()); // landmarks: 21 × {x, y, z}
```

## Limits

- Synthetic events are "untrusted": they can't open native `<select>` menus, start native HTML drag-and-drop, or trigger browser zoom. Text selection isn't supported.
- Cross-origin iframes can't receive events (browser security). Same-origin iframes and open shadow roots work.
- Sites with a strict Content Security Policy block the bookmarklet.
