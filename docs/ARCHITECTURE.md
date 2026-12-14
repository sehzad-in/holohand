# Architecture

```
camera (getUserMedia)
   │  640×480 video, mirrored only in the preview
   ▼
MediaPipe HandLandmarker (VIDEO mode, GPU → CPU fallback, lazy-loaded)
   │  21 landmarks × up to 2 hands, per frame
   ▼
features.ts   palm length, pinch ratio, finger extension (tip/PIP), cursor anchor
   ▼
engine.ts     GestureEngine: a pure state machine, no DOM
   │  • adaptive active zone (size from hand scale, recentre on acquisition, clutch at edges)
   │  • One-Euro cursor filter
   │  • pose debounce + pinch hysteresis
   │  • retroactive press point and cursor lock around pinches
   │  • drag / swipe / palm scroll / fist / two-hand logic
   ▼  GestureEvent[] in normalized screen space
index.ts      Controller: events → holohand:* CustomEvents + listeners
   ├─ synthetic.ts  pointer / mouse / wheel / key events, iframe + shadow-DOM aware
   └─ overlay.ts    shadow-DOM cursor, preview + skeleton, explainer, coach, toast, badge
```

## Key decisions

- **Cursor anchor = index and middle knuckles.** Fingertips move when you pinch; knuckles don't. This removed ~55 px of click drift in tests.
- **Retroactive press point.** A pinch is recognised a couple of frames after the fingers start closing. The click lands where the cursor was 140 ms earlier.
- **Open palm is a mode.** In scroll mode the cursor is pinned and the zone follows the hand, so leaving the mode never makes the cursor jump.
- **Swipes must start from an open palm, be fast, and not be the return stroke.** Quick cursor moves with a relaxed hand never swipe.
- **A fist never clicks.** Closing a hand passes through a pinch-like shape. Pinches that end in a fist are cancelled.
- **Finger extension is tip-to-wrist over PIP-to-wrist.** Scale-free, and separates a fist from an open hand cleanly.

## Testing the real pipeline without a human

`e2e/synthetic/hand-renderer.js` builds a hand from capsules in Three.js. Real MediaPipe detects it. Scripted timelines are rendered to `.y4m` and played through Chromium's fake webcam, which makes end-to-end tests deterministic. `record-landmarks.mjs` records MediaPipe's output for those videos into the Vitest fixtures.
