import type { Settings } from './types';

/**
 * The v1 core. HoloHand v1 does three things: point and click (pinch, middle pinch for right click, pinch and move to
 * drag), fist to scroll, and an off switch (Ctrl+Alt+H, and a resting hand never acts).
 *
 * Everything else (head control, mouth click, dwell click, tilt to aim, the mouse-like "precise" cursor, pinky zoom, flicks) is
 * hidden, not deleted: its code and the user's stored values stay, and this lock only switches it off in what the app
 * actually uses. Bringing one back in v1.1 = removing one line here (and adding its control to the panel).
 *
 * The lock is applied to the settings the app *runs on*, never to the file on disk, so nothing the user saved is lost.
 * `all = true` (dev and tests only, see HOLOHAND_ALL_FEATURES in main.ts) lifts it.
 */
export function coreSettings(s: Settings, all = false): Settings {
  if (all) return s;
  return {
    ...s,
    control: 'hand',
    mouthClick: false,
    dwellMs: 0,
    palmAim: false,
    // The cursor sits where the hand is (as in 0.3). The mouse-like 'precise' mode drifted away from the hand.
    pointer: 'direct',
    // The glowing circle always stays (Sehzad, 2026-12-15).
    halo: true,
    gestures: { ...s.gestures, zoom: false, swipe: false },
  };
}

/** Settings the v1 panel lets the user change. Anything else sent from a renderer is ignored. */
export const CORE_EDITABLE: ReadonlySet<string> = new Set([
  'enabled', 'sensitivity', 'sounds', 'cameraId', 'launchAtLogin', 'onboarded',
]);
