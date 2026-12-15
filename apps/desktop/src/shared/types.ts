/** Settings shared by the main process, the engine host (overlay) and the control panel. */
export type SwipeAction = 'arrows' | 'history' | 'desktops' | 'media' | 'off';
export type PerfMode = 'quality' | 'balanced' | 'battery';
export type HandPref = 'auto' | 'right' | 'left';
export type FlickDir = 'left' | 'right' | 'up' | 'down';
/** direct = the screen maps the hand zone; precise = mouse-like, with acceleration (lift the hand to reposition). */
export type PointerMode = 'direct' | 'precise';

export interface Settings {
  /** Hand control on/off (global shortcut Ctrl+Alt+H). */
  enabled: boolean;
  /** Cursor sensitivity 1..10: higher = less hand travel to cross the screen. */
  sensitivity: number;
  /** Cursor smoothing 1..10: higher = steadier but a touch more lag. */
  smoothing: number;
  /** Finger closure (50..98 %) at which a pinch fires. */
  pinchAt: number;
  /** Scroll speed 1..10. */
  scrollSpeed: number;
  /** Natural scrolling (content follows the hand). */
  naturalScroll: boolean;
  /** Gesture toggles. */
  gestures: { leftClick: boolean; drag: boolean; rightClick: boolean; scroll: boolean; zoom: boolean; swipe: boolean };
  /** Legacy (≤0.3): one preset for all flicks. Migrated into `flicks` on load. */
  swipeAction?: SwipeAction;
  /** Shortcut id (see shared/shortcuts.ts) fired by each flick direction. */
  flicks: Record<FlickDir, string>;
  /** Typed combos ("ctrl+shift+t") for directions set to 'custom'. */
  flickCustom: Partial<Record<FlickDir, string>>;
  /** What drives the cursor: a hand, or the head (hands-free). */
  control: 'hand' | 'head';
  /** Head control: open your mouth briefly to click. */
  mouthClick: boolean;
  /** How the hand drives the cursor. */
  pointer: PointerMode;
  /** A hand that isn't facing the camera (typing, resting, reaching for a mug) never clicks, scrolls or flicks. */
  restGuard: boolean;
  /** Dwell click: hold the cursor still this long (ms) to click. 0 = off. */
  dwellMs: number;
  /** Last "Set up for…" choice (see shared/modes.ts). Informational: every setting stays editable. */
  mode: string;
  /** Tilting the palm also aims the cursor, like a flashlight. */
  palmAim: boolean;
  /** Click sounds. */
  sounds: boolean;
  volume: number;
  /** Cursor sticks to window buttons (minimize / maximize / close). */
  snap: boolean;
  /** Glowing halo around the real cursor. */
  halo: boolean;
  performance: PerfMode;
  hand: HandPref;
  /** Camera deviceId, '' = default. */
  cameraId: string;
  /** Display id the hand maps to, 0 = primary. */
  displayId: number;
  launchAtLogin: boolean;
  /** Finished the first-run walkthrough. */
  onboarded: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  sensitivity: 6,
  smoothing: 5,
  pinchAt: 85,
  scrollSpeed: 5,
  naturalScroll: true,
  gestures: { leftClick: true, drag: true, rightClick: true, scroll: true, zoom: true, swipe: true },
  flicks: { left: 'arrow-left', right: 'arrow-right', up: 'arrow-up', down: 'arrow-down' },
  flickCustom: {},
  control: 'hand',
  mouthClick: false,
  pointer: 'precise',
  restGuard: true,
  dwellMs: 0,
  mode: 'everyday',
  palmAim: true,
  sounds: true,
  volume: 0.5,
  halo: true,
  snap: true,
  performance: 'balanced',
  hand: 'auto',
  cameraId: '',
  displayId: 0,
  launchAtLogin: false,
  onboarded: false,
};

const LEGACY_FLICKS: Record<string, Record<FlickDir, string>> = {
  arrows: { left: 'arrow-left', right: 'arrow-right', up: 'arrow-up', down: 'arrow-down' },
  history: { right: 'back', left: 'forward', up: 'page-up', down: 'page-down' },
  desktops: { left: 'desktop-right', right: 'desktop-left', up: 'task-view', down: 'show-desktop' },
  media: { right: 'next-track', left: 'prev-track', up: 'volume-up', down: 'play-pause' },
  off: { left: 'none', right: 'none', up: 'none', down: 'none' },
};

export function mergeSettings(base: Settings, patch: Partial<Settings>): Settings {
  const p = { ...patch };
  // 0.3 settings files carry one swipeAction preset: turn it into per-direction shortcuts once.
  if (p.swipeAction && !p.flicks) p.flicks = LEGACY_FLICKS[p.swipeAction];
  delete p.swipeAction;
  const out: Settings = {
    ...base, ...p,
    gestures: { ...base.gestures, ...(p.gestures || {}) },
    flicks: { ...base.flicks, ...(p.flicks || {}) },
    flickCustom: { ...base.flickCustom, ...(p.flickCustom || {}) },
  };
  delete out.swipeAction;
  return out;
}

export type MouseButton = 'left' | 'right' | 'middle';

/** OS input commands sent from the engine host to the main process. Coordinates are 0..1 of the target display. */
export type InputAction =
  | { t: 'move'; x: number; y: number }
  | { t: 'down'; b: MouseButton }
  | { t: 'up'; b: MouseButton }
  | { t: 'click'; b: MouseButton }
  | { t: 'scroll'; dx: number; dy: number }
  | { t: 'zoom'; steps: number }
  | { t: 'keys'; combo: string[] };

/** Live telemetry from the engine host to the control panel. */
export interface Telemetry {
  fps: number;
  delegate: string;
  hands: number;
  pose: string;
  gesture: string;
  /** Closure 0..1 for index, middle, ring, pinky. */
  fingers: number[];
  x: number;
  y: number;
  landmarks: { x: number; y: number }[][];
  status: 'loading' | 'running' | 'paused' | 'nocamera' | 'denied' | 'error';
  /** Picture brightness 0..1 (sampled every 2 s), for a "too dark" hint. */
  light?: number;
  message?: string;
}
