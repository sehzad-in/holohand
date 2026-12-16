# Steadiness and click accuracy

A webcam sees a hand about 30 times a second, every landmark wobbles by a few pixels, and the act of pinching moves the hand. This page explains what HoloHand does about each of those, in the order the signal flows. Code lives in `apps/desktop/src/renderer/pointer.ts` and `mapper.ts`; the shared engine is `packages/holohand/src/engine.ts`.

## 1. Filter the palm, not a fingertip

Fingertips are the noisiest landmarks. The cursor follows the palm centre (wrist plus four knuckles), smoothed with a One-Euro filter (Casiez et al., CHI 2012): a low cut-off while the hand is still, opening up as it speeds up. The Steadiness slider lowers the minimum cut-off by 20% per step.

## 2. Two cursor styles

- **Direct (default, and the only style in the 1.0 app).** The hand zone (about 2.1 palm lengths tall, sized by your distance from the camera) maps onto the screen, so the cursor is always where your hand is. The zone follows the hand when you push past its edge.
- **Mouse-like (off in 1.0.1).** The cursor moves by how much the hand moves, with pointer acceleration: a slow hand moves the cursor at 0.5×, a fast hand at up to 1.7×. It was the default from 0.5 to 1.0.0. On a real hand it felt worse than 0.3: slow moves were halved (laggy), the cursor drifted away from where the hand was, and reaching an edge needed a "lift and reposition" that nobody knew to do. Measured on the recorded showreel, cursor motion matched hand motion with a correlation of 0.67, against 0.97 for direct.

## 3. Pinch-onset freeze

More filtering does not fix "the click landed next to the button": closing the fingers drags the hand, and a smoother cursor just drags later. Instead:

- The closure speed of the strongest pinch is tracked every frame. Above 2 closure-fractions per second (a relaxed hand curls at about 0.5 per second; a deliberate pinch at 3 to 6) the cursor **freezes**, for up to 120 ms (320 ms before 1.0.1, long enough to feel stuck).
- The click lands at the cursor position from a frame or two *before* the closing was detected.
- In mouse-like mode only, while the fingers are inside the band just below the click threshold, the cursor moves at only 40% of the hand's motion (after PinchLens, ISMAR 2023). In direct mode this left the cursor trailing the hand, so it is off there.
- In Direct mode the cursor catches back up with the hand over about a quarter second afterwards, instead of jumping.

## 4. A dead zone that melts with speed

A "dragged anchor" filter ignores motion inside a small circle around the cursor (Steadiness slider: 0.18% to 0.9% of the screen height). The circle shrinks to 15% of its size as the hand speeds up, so a still hand is rock steady and a moving hand has no added lag.

## 5. Clicks you didn't mean are worse than clicks you missed

- **Rest guard.** A palm turned edge-on to the camera (typing on a laptop, resting on the desk, holding a mug) or sitting at the very bottom of the picture is *resting*: it never clicks, scrolls, zooms or flicks. Raised palms in our recordings face the camera at |n<sub>z</sub>| ≈ 0.9 or more; the guard trips below 0.35 held for 160 ms, and releases after 220 ms of facing the camera again.
- **Arming.** A freshly raised hand moves the cursor at once but acts only after 250 ms.
- **Fist guard.** Opening or closing a fist sweeps the fingertips past the thumb; no pinch can start within 450 ms of a fist.
- **Hysteresis.** A pinch starts at the click threshold and only ends well below it.

## 6. Double-clicks

Windows pairs two clicks only if they land within 4 pixels. A second tap within 550 ms and 3% of the screen of the first lands exactly on the first.

## 7. Dwell click (optional)

Holding the cursor within 1.2% of the screen for 0.6 to 2 seconds clicks, with a ring that fills on the cursor. After any click the cursor must move away before another dwell can start. Off by default: for most people it fires when they only paused to read.

## 8. Fit the click to the hand

Hands, cameras and lighting differ. "Fit it to my hand" in the panel measures the relaxed hand for 2.5 seconds and then three natural pinches, and sets the click threshold just under the weaker pinches while staying at least 10 points above the relaxed hand. Clicks are muted while it measures.

## How it's tested

`apps/desktop/test/pointer.test.ts` covers each of the above with synthetic hands (tremor in, steadiness out; a pinch that dips the hand 3% of the screen moves the cursor under 0.6%) and replays recorded MediaPipe landmark fixtures through the real engine and mapper in both cursor styles. `apps/desktop/test/e2e` runs the real Electron app against a fake webcam playing a synthetic hand video. None of this replaces a real hand: report what feels wrong in an issue, with your camera and lighting.
