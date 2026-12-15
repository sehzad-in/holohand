# HoloHand for desktop

Control your whole computer with one hand: every app, every window, every site. A small tray app that turns your webcam into a mouse. 100% on-device: the camera picture never leaves your computer, no account, no analytics.

Windows first. macOS and Linux build and run, but their OS input backends (CGEvent, uinput) are next on the roadmap.

## Gestures

| Hand | Does |
| --- | --- |
| Move your palm | Moves the real cursor, like a mouse: slow moves are precise, fast moves travel far. Lower your hand and raise it somewhere else to reposition, the way you'd lift a mouse. A resting hand's natural shake is ignored. (Prefer the screen to map your hand? Pick **Direct** under Cursor style.) |
| Tilt your palm | Aims the cursor like a flashlight (switchable). |
| Index + thumb, tap | Left click. The cursor freezes the moment your fingers start closing, so the click lands where you aimed, not where the pinch twitched it. Tap twice for a double-click. Fires at 85% closed by default, or use **Fit it to my hand** to measure your own pinch. |
| Index + thumb, hold and move | Drag: select text, move windows, drag files. A shaky pinch stays a click. |
| Middle + thumb, tap | Right click |
| Pinky + thumb, move up / down | Zoom in / out (Ctrl + wheel) in browsers, maps, image viewers, Office |
| Fist, move any direction | Scroll up, down or sideways: the page follows your fist like a touchscreen (a mostly up/down move stays up/down), faster moves go further, open your hand to let it glide. The cursor stays parked so the scroll goes to that window. |
| Flick with a flat hand | A shortcut per direction: pick from ~35 (arrows, back / forward, next tab, Alt+Tab, task view, show desktop, copy / paste, media…) or type your own, like `Ctrl + Shift + T`. Fires mid-stroke; bringing the hand back doesn't count. |
| Relaxed or open hand | Only moves the cursor. Nothing clicks or scrolls. Pinches that start as a fist opens are ignored. |
| Resting hand (typing, on the desk, holding a mug) | Nothing at all. A palm that isn't facing the camera, or sits at the bottom of the picture, never clicks, scrolls or flicks. A freshly raised hand moves the cursor at once but acts only after a quarter second. |
| Hold the cursor still (optional) | Clicks, for tired or shaky hands. Off by default. |
| Near minimize / maximize / close | The cursor sticks to the button so a pinch lands (switchable) |

`Ctrl + Alt + H` pauses or resumes from anywhere. Closing the window keeps HoloHand in the tray.

## Set up for…

One click sets HoloHand up for a situation; every setting stays editable afterwards.

| Mode | What changes |
| --- | --- |
| Everyday computer | Every gesture on. |
| Presenting | Flick left / right for next / previous slide, extra steadiness, no zoom or right click to trigger by accident. |
| Hands busy (cooking, workshop) | Less reach, forgiving pinches, fist to scroll, flick up / down to turn the page. |
| Couch and media | Most reach, flicks for next / previous track, volume and pause. |
| Steady help (shaky or tired hands) | Click by holding still, maximum steadiness, gentler pinches, flicks off. |
| Hands-free (head) | Your head drives the cursor: turn to move, hold still to click (or open your mouth, if you switch that on). Close both eyes for 1.5 s to pause (read, talk, rest), and again to resume. For when hands are busy, tired or not an option. |

## Practice

**Practice: click 8 targets with your hand** in the panel gives you a score (hits, misses, seconds per target) and suggests the one setting most likely to help.

## Settings

Control with (hand or head), cursor style (mouse-like or direct), ignore resting hands, click by holding still, sensitivity (how far your hand travels to cross the screen), steadiness, how closed a pinch must be to click, scroll speed and direction, each gesture on/off, tilt to aim, a shortcut for each flick direction, click sounds and volume, the glow around the cursor, camera, tracking mode, left/right/either hand (the other hand is then ignored completely), which screen, start with Windows. The panel shows a live closure meter for index, middle and pinky with the click line drawn on it, so you can see exactly why a pinch did or didn't fire.

## How it works

```
webcam ─▶ MediaPipe HandLandmarker (GPU, WASM, bundled offline)
       ─▶ GestureEngine (packages/holohand, shared with the web library)
       ─▶ DesktopMapper (gestures → mouse/keys, src/renderer/mapper.ts)
       ─▶ IPC ─▶ InputRouter ─▶ Windows SendInput (koffi FFI, no native build)
```

- The engine runs in a full-screen, transparent, click-through overlay window that also draws the cursor halo. It reads frames straight from the camera track (`MediaStreamTrackProcessor`), so tracking keeps full speed when no window is visible, and Chromium background throttling is switched off.
- The cursor is interpolated at display refresh and led along its velocity between camera frames, so it glides instead of stepping at 30 fps. Steadiness and click accuracy are explained in [docs/STEADINESS.md](../../docs/STEADINESS.md).
- Moves go through `SendInput` with absolute virtual-desktop coordinates, so multi-monitor and high-DPI setups map correctly.
- Windows can't let any app inject input into apps running as administrator (UIPI). Run HoloHand as administrator if you need to control those.

## Develop

```bash
pnpm install
cd apps/desktop
pnpm start          # build + run
pnpm test           # mapper / router unit tests
pnpm e2e            # launches Electron with a fake webcam (Linux: wrap in xvfb-run)
pnpm dist:win       # the one Windows file, release/HoloHand-x.y.z.exe (run on Windows)
```

The **Desktop app** GitHub workflow builds the Windows installer on every push, runs the unit tests and a smoke test that moves the real cursor with `SendInput` and reads it back, and uploads `HoloHand-x.y.z.exe` as a single file (not a zip). Double-clicking it installs HoloHand for the current user in a few seconds, with no wizard or questions, and opens it.

Test hooks (env vars): `HOLOHAND_FAKE_VIDEO=<file.y4m>` plays a video as the webcam, `HOLOHAND_INPUT_LOG=<file>` records OS input as JSON lines instead of sending it, `HOLOHAND_DELEGATE=CPU`, `HOLOHAND_SOFTWARE_GL=1`, `HOLOHAND_USER_DATA=<dir>`.
