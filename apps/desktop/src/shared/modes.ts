/**
 * "Set up for…" modes: one click turns HoloHand into the right tool for a situation. Each mode is only a settings patch,
 * so every setting stays editable afterwards.
 */
import { DEFAULT_SETTINGS, type Settings } from './types';

export interface Mode {
  label: string;
  /** One line for the panel. */
  blurb: string;
  patch: Partial<Settings>;
}

const all = (on: boolean) => ({ leftClick: on, drag: on, rightClick: on, scroll: on, zoom: on, swipe: on });

export const MODES: Record<string, Mode> = {
  everyday: {
    label: 'Everyday computer',
    blurb: 'Every gesture on. Your hand is a mouse.',
    patch: {
      pointer: 'precise', dwellMs: 0, restGuard: true, sensitivity: DEFAULT_SETTINGS.sensitivity, smoothing: DEFAULT_SETTINGS.smoothing,
      pinchAt: DEFAULT_SETTINGS.pinchAt, gestures: all(true), flicks: { ...DEFAULT_SETTINGS.flicks }, palmAim: true,
    },
  },
  present: {
    label: 'Presenting',
    blurb: 'Flick for the next or previous slide, pinch to click. The glow helps the room follow your cursor.',
    patch: {
      pointer: 'precise', dwellMs: 0, restGuard: true, smoothing: 7, palmAim: false, halo: true,
      gestures: { ...all(true), zoom: false, rightClick: false },
      flicks: { left: 'arrow-right', right: 'arrow-left', up: 'none', down: 'none' },
    },
  },
  kitchen: {
    label: 'Hands busy (cooking, workshop)',
    blurb: 'Big, forgiving moves for a recipe or a manual: fist to scroll, flick up or down to turn the page.',
    patch: {
      pointer: 'precise', dwellMs: 0, restGuard: true, sensitivity: 8, smoothing: 7, pinchAt: 80, palmAim: false,
      gestures: { ...all(true), rightClick: false, drag: false },
      flicks: { left: 'arrow-right', right: 'arrow-left', up: 'page-down', down: 'page-up' },
    },
  },
  couch: {
    label: 'Couch and media',
    blurb: 'From across the room: flick to skip tracks, change volume and pause.',
    patch: {
      pointer: 'precise', dwellMs: 0, restGuard: true, sensitivity: 9, smoothing: 7, palmAim: false,
      gestures: { ...all(true), drag: false, zoom: false },
      flicks: { right: 'next-track', left: 'prev-track', up: 'volume-up', down: 'play-pause' },
    },
  },
  access: {
    label: 'Steady help (shaky or tired hands)',
    blurb: 'Hold the cursor still to click, extra steadiness, gentler pinches, no flicks to trigger by accident.',
    patch: {
      pointer: 'precise', dwellMs: 900, restGuard: true, sensitivity: 7, smoothing: 9, pinchAt: 75, palmAim: false,
      gestures: { ...all(true), swipe: false, zoom: false },
    },
  },
};

/** Settings after choosing a mode. */
export function applyMode(id: string): Partial<Settings> | null {
  const m = MODES[id];
  return m ? { ...m.patch, mode: id } : null;
}
