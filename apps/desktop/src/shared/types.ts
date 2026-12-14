/** Settings shared by the main process, the engine host (overlay) and the control panel. */
export type SwipeAction = 'arrows' | 'history' | 'desktops' | 'media' | 'off';
export type PerfMode = 'quality' | 'balanced' | 'battery';
export type HandPref = 'auto' | 'right' | 'left';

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
  swipeAction: SwipeAction;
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
  swipeAction: 'arrows',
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

export function mergeSettings(base: Settings, patch: Partial<Settings>): Settings {
  return { ...base, ...patch, gestures: { ...base.gestures, ...(patch.gestures || {}) } };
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
  message?: string;
}
