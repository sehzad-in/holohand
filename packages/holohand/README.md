# HoloHand

**Control any webpage with your hands.** Pinch to click, open your palm to scroll, flick to swipe, stretch two hands to zoom. Runs entirely in the browser; your camera feed never leaves the device. No analytics.

![HoloHand demo](https://raw.githubusercontent.com/sehzad-in/holohand/main/docs/media/hero.webp)

[Live demo](https://holohand.vercel.app) · [GitHub](https://github.com/sehzad-in/holohand) · [API reference](https://github.com/sehzad-in/holohand/blob/main/docs/API.md)

## Script tag

```html
<script src="https://cdn.jsdelivr.net/npm/holohand@0.1/dist/holohand.js" data-autostart></script>
```

## npm

```bash
npm install holohand
```

```js
import HoloHand from 'holohand';

await HoloHand.start();
HoloHand.on('pinch', ({ clientX, clientY }) => console.log('pinch at', clientX, clientY));
HoloHand.on('swipe', ({ direction }) => console.log('swiped', direction));
```

Gestures also arrive as `holohand:*` DOM events and as ordinary pointer, wheel and keyboard events, so existing pages work without changes.

| Gesture | Event |
| --- | --- |
| Pinch | `pinch` (click) |
| Pinch and move | `dragstart` / `drag` / `dragend` |
| Open palm | `scroll` |
| Flick | `swipe` (left, right, up, down) |
| Fist | `fist` / `fistend` |
| Two-hand pinch | `twohand` (scale, rotation) |

### Optional sound effects

```js
import { attachSounds } from 'holohand/sounds';
const sfx = attachSounds(HoloHand, { volume: 0.6 }); // call from a click; sfx.setMuted(true) to silence
```

Synthesized at runtime with Web Audio (no audio files). Script tag: load `dist/holohand-sounds.js` after `holohand.js`, then call `HoloHand.sounds()`.

28.9 KB minified, zero runtime dependencies. Hand tracking by [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker), lazy-loaded; self-host it with `assetsBase`.

MIT © Sehzad
