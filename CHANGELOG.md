# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Desktop 1.0.1: as quick as 0.3 again
1.0 felt worse than 0.3 with a real hand. Replaying recorded hands through both versions showed why, and this fixes it while keeping 1.0's fixes (no stray clicks from a closing fist, the always-on glow, the late-pinch guard).
- **The cursor sits where your hand is again**, like 0.3. Since 0.5 the default was a mouse-like cursor with acceleration: slow moves went at half speed, the cursor drifted away from the hand, and reaching an edge needed a "lift your hand" move. On the recorded showreel the cursor now tracks the hand with a 0.97 motion match (0.3: 0.99, 1.0.0: 0.67).
- **No more sticky moments before a click.** When your fingers start closing the cursor now pauses for at most 0.12 s (was 0.32 s) and catches back up twice as fast, and it no longer slows to 40 % while your fingers half-curl. Clicks still land where you aimed: they use where the cursor was before your fingers moved.
- **A hand pointing with the palm turned sideways keeps working.** The "resting hand" check used to freeze the cursor and ignore clicks whenever your palm was not facing the camera. Now only a hand low in the picture (typing, on the desk) counts as resting.

### Desktop 1.0.0: three things, done well
- **Cut to the core.** HoloHand 1.0 moves the cursor, clicks (pinch), right-clicks (middle pinch), drags, scrolls (fist), and pauses (`Ctrl + Alt + H`, or just rest your hand). Everything else is switched off: pinky zoom, flicks and shortcuts, tilt to aim, dwell click, the mouse-like cursor (as of 1.0.1; 1.0.0 cut the direct one), modes, practice targets and head control. Their code stays, behind one lock (`src/shared/core.ts`); your saved settings for them are kept, not deleted.
- **A two-setting panel**: sensitivity and click sounds. Camera and start with Windows are tucked under "Camera and startup". The welcome is one line and four gestures.
- The glow around the cursor is always on.
- Fixed: closing your hand into a fist could still click or press the mouse button when the hand tracker reported the pinch late (a fist on its way shut). A pinch that arrives with the fingers already shut, or with the whole hand curling from open, is never a press, and a tap that ends with the hand curled right after being open waits about a tenth of a second (two camera frames when slower) to make sure no fist follows before it clicks. In the sandbox's 10 fps fake-camera test this went from about 1 stray press in 4 runs to none in 12.
- Fixed: with zoom off, a pinky + thumb pinch could be read as an index pinch and left-click. The pinky is now always tracked, so a pinky pinch does nothing.
- Tests: the v1 lock, the panel's four controls, and replays of the late-pinch traces.

### Desktop 0.6.1: the glow always stays, one file to download
- **The glowing circle is always on screen** while hand control is on. It is brighter (the same teal glow as the web cursor, with a dark rim so it shows on white pages too), follows your hand, and when no hand is in view it stays, dimmer, on the mouse cursor instead of disappearing. It only goes away when you pause HoloHand or switch the glow off.
- The overlay that draws the glow puts itself back if Windows minimises or hides it (Win + D, "Show desktop") or another always-on-top app covers it.
- Fixed: the fist-scroll arrows above and below the circle showed all the time.
- Fixed: closing your hand into a fist could press the mouse button (a stray drag) on slow cameras, because the index tip swept past the thumb before the fist was recognised. A drag now only begins once that moment has passed; a very quick pinch-and-move still drags.
- **One file.** The Windows build is a single `HoloHand-x.y.z.exe`, uploaded without a zip around it. Double-click it and HoloHand installs itself for you in a few seconds (no wizard, no questions, no admin prompt) and opens. No more choosing between a setup file and a portable file.

### Desktop 0.6.0: hands-free, practice, and fixes
- **Hands-free head control** ("Control with: My head", or the Hands-free mode): turn your head to move the cursor; quick turns go far, slow turns back barely move it. Hold still to click, or switch on "Open your mouth to click". Runs on-device with MediaPipe's face model, bundled with the app. Close both eyes for 1.5 s to pause (no moves, no clicks) and again to resume, so reading or talking never triggers a dwell click.
- **Practice targets**: click 8 targets with your hand, get a score and one setting to change.
- **"Too dark" hint** when the camera picture is too dim for reliable tracking.
- **Modes in the tray menu**, and arrow keys move between modes in the panel.
- Fixes: a curled ring finger no longer slows the cursor; a tap always clicks where the pinch began; dwell never clicks again right after a pinch click; no cursor lead while the hand is calm or frozen; no freeze during fast sweeps; on slow cameras (5 fps), a pinch that turns into a fist is never a click or a drag, and the fist guard stretches with the frame time.
- CI cancels superseded runs; desktop unit tests no longer need the library built first.

### Desktop 0.5.0: steadiness, accuracy and modes
- **Mouse-like cursor (new default).** Pointer acceleration: slow hand = precise, fast hand = far. No fixed hand zone, so no reaching; lower and raise the hand to reposition. The old behaviour is still there as Cursor style: Direct.
- **Clicks land where you aimed.** The cursor freezes the moment the fingers start closing fast, slows to 40% as they near the click threshold, and the click lands where the cursor was before the closing began.
- **Steadier at rest, no lag in motion.** The tremor dead zone now melts away as the hand speeds up, and the cursor no longer leads its target while the hand is nearly still.
- **Resting hands never act.** A palm that isn't facing the camera (typing, on the desk, holding a mug) or sits at the bottom of the picture can't click, scroll, zoom or flick. A freshly raised hand moves the cursor at once and acts after 250 ms. Switchable.
- **Double-clicks pair reliably**: a quick second tap lands exactly on the first.
- **Click by holding still** (opt-in dwell click) for tired or shaky hands.
- **Set up for…**: one-click modes for everyday use, presenting, hands-busy (cooking, workshop), couch and media, and steady help.
- **Fit it to my hand**: measures your relaxed hand and three pinches and sets the click threshold for you.
- docs/STEADINESS.md explains every step of the pipeline.

### Changed (from real-hand testing)
- Demo and Try page use the new mark, favicon and social card.
- Camera errors say what happened: "in use by another app" is no longer reported as "no camera found".
- Toasts and hints wrap on small screens instead of running off the edge.
- Demo: a "Turn on hands" button and `Alt+H` bring hands back after choosing the mouse; sound effects start off; cancelling the screen-share picker no longer records a hollow clip; the 8 MB model is no longer preloaded for visitors who never turn the camera on; status readouts use plain words.
- Try page: no second consent dialog, the hand button shows the real state, and the copy-paste snippet loads from the live demo until the npm package is published.
- Pinches are per finger and forgiving: thumb + index clicks and drags, thumb + middle right-clicks (`rightclick`), thumb + pinky zooms (`zoomstart` / `zoom` / `zoomend`). A pinch fires at 85% closed, and pinching with the other fingers curled no longer reads as a fist.
- New engine options `sensitivity` (one knob for pinch threshold, reach and flick speed) and `pinchAt` / `pinchRelease`, replacing `pinchEnter` / `pinchExit`.
- Flicks start from any flat-ish hand, need less travel and speed, and still count when the tracker loses a fast hand mid-motion.
- Less lag: `performance: 'auto'` starts at full camera rate, low mode no longer caps detection at 15 fps, a clearly closed pinch skips the debounce, and the cursor leads its target between camera frames.
- Easier edges: a smaller active zone, 10% overscan, and the zone can slide further when you push past an edge.
- Demo: Sensitivity slider, Light graphics switch (turns on by itself when tracking is slow), and a Tuning panel with live per-finger readings (also `?debug`).
- Opening a fist no longer fires a right click or click: no pinch can start within 450 ms of a fist (found in the second real-hand test).
- Script-tag size budget raised from 30 KB to 32 KB.

### Added
- Windows desktop app preview (`apps/desktop`): a tray app that drives the real cursor with the same engine. Thumb + index clicks and drags, thumb + middle right-clicks, thumb + pinky zooms, a fist scrolls, flicks switch apps. Installer built by CI.
- Brand identity: the pinch mark, lowercase Unbounded wordmark, lockups, app and tray icons (`.ico`), favicon set, OG card, GitHub social card and README hero, all generated from `tools/brand` (`pnpm brand`). Guide in `docs/BRAND.md`.
- Optional gesture sound effects: `holohand/sounds` (ESM) and `dist/holohand-sounds.js` (script tag, `HoloHand.sounds()`). Ten synthesized Web Audio sounds, volume and mute, per-sound file overrides, a `stream()` for recording. Off unless you attach it; the core build is unchanged.
- Demo: a Settings menu with a Sound effects switch and volume, saved in the browser. Record clip now includes the gesture sounds.
- The hero film has a soundtrack: the same gesture sounds, timed to the real events in the film, over a quiet generated pad.
- The demo can be built for a sub-path (`BASE=/holohand/`), for GitHub Pages.

## [0.1.0] - 2026-12-14

### Added
- Holographic-foil visual identity: default cursor colour `#8ff5e1`, overlay restyled to match the demo.
- Redesigned demo (aurora backdrop, iridescent core, custom gesture glyphs, mobile layout) and Try page.
- `tools/make-film.mjs`: deterministic 60 fps hero film rendered frame by frame from the real demo.
- `holohand` library: one script tag adds hand control to any page.
- Gestures: pinch (click), pinch-drag, open-palm scroll with inertia, swipe left/right/up/down, point, fist, open palm, two-hand scale and rotate.
- API: `HoloHand.start(options)`, `stop`, `toggle`, `on`, `feed`, `setOptions`, `getState`, plus `holohand:*` DOM CustomEvents.
- Synthetic pointer, mouse, wheel and keyboard events so existing sites work with zero code, including same-origin iframes and open shadow roots.
- One-Euro smoothing, hysteresis + debounce state machine, retroactive press point, adaptive active zone with clutch.
- Hologram cursor with pinch-progress ring, magnetic snapping, ripple and trail; camera preview with skeleton overlay.
- Camera permission explainer, mouse/keyboard fallback, Alt+H toggle, `prefers-reduced-motion` support.
- Performance modes (`auto`, `quality`, `balanced`, `low`) and self-hosting via `assetsBase`.
- Demo site with Three.js hologram scenes and a "Record clip" button that exports a branded MP4/WebM.
- "Try it on any site" page with bookmarklet and sample pages.
- Vitest suite on recorded MediaPipe landmark fixtures; Playwright e2e using Chromium's fake webcam with a procedurally rendered hand.
