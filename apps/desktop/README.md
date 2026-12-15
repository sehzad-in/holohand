# HoloHand for desktop

Control your whole computer with one hand: every app, every window, every site. A small tray app that turns your webcam into a mouse. 100% on-device: the camera picture never leaves your computer, no account, no analytics.

Windows first. macOS and Linux build and run, but their OS input backends (CGEvent, uinput) are next on the roadmap.

## Download

Get **HoloHand-x.y.z.exe** from the [latest release](https://github.com/sehzad-in/holohand/releases/latest). Double-click it: HoloHand installs itself for you in a few seconds (no wizard, no admin prompt) and opens. Windows may show "Windows protected your PC" because the app isn't code-signed yet: click **More info**, then **Run anyway**.

## What it does

HoloHand 1.0 does three things, and tries to do them well:

| Hand | Does |
| --- | --- |
| Move your open hand | Moves the real cursor, like a mouse: slow moves are precise, fast moves travel far. Lower your hand and raise it somewhere else to reposition, the way you'd lift a mouse. A glowing circle shows where it is. |
| Index + thumb, tap | Left click, where the cursor was before your fingers started closing. Tap twice to double-click. |
| Index + thumb, hold and move | Drag: select text, move windows, drag files. |
| Middle + thumb, tap | Right click. |
| Fist, move any direction | Scroll. The page follows your fist; open your hand to stop. |
| Resting hand (typing, on the desk, holding a mug) | Nothing at all. |

`Ctrl + Alt + H` pauses or resumes from anywhere. Closing the window keeps HoloHand in the tray.

## Settings

Sensitivity (how far your hand travels to cross the screen) and click sounds on or off. Camera choice and start with Windows sit under **Camera and startup**. That's all.

## Built but switched off in 1.0

Pinky zoom, flicks with shortcuts, tilt to aim, click by holding still, the "direct" cursor, modes, practice targets and hands-free head control are still in the code, switched off by one lock in `src/shared/core.ts`. Each comes back only when real users ask for it. Developers can run them with `HOLOHAND_ALL_FEATURES=1` (never in an installed build).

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

Test hooks (env vars): `HOLOHAND_ALL_FEATURES=1` lifts the 1.0 core lock, `HOLOHAND_FAKE_VIDEO=<file.y4m>` plays a video as the webcam, `HOLOHAND_INPUT_LOG=<file>` records OS input as JSON lines instead of sending it, `HOLOHAND_DELEGATE=CPU`, `HOLOHAND_SOFTWARE_GL=1`, `HOLOHAND_USER_DATA=<dir>`.
