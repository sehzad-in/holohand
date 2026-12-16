// Scripted hand performances, rendered to fake-webcam videos.
// World units: x in [-28, 28] spans the frame width, y in [-21, 21] the height.
// NOTE: HoloHand mirrors x (selfie view), so moving the hand to -x moves the cursor right.
export const FPS = 30;

const ease = (t) => t * t * (3 - 2 * t);
/** Keyframe interpolation: frames = [[time, pose], ...]; numeric fields eased, others stepped. */
export function kf(t, frames) {
  if (t <= frames[0][0]) return { ...frames[0][1] };
  for (let i = 1; i < frames.length; i++) {
    const [t1, b] = frames[i];
    const [t0, a] = frames[i - 1];
    if (t <= t1) {
      const k = ease((t - t0) / Math.max(1e-6, t1 - t0));
      const out = { ...a, ...b };
      for (const key of Object.keys(out)) {
        const va = a[key] ?? 0, vb = b[key] ?? 0;
        if (typeof va === 'number' && typeof vb === 'number') out[key] = va + (vb - va) * k;
      }
      return out;
    }
  }
  return { ...frames[frames.length - 1][1] };
}

const OPEN = { index: 0, middle: 0, ring: 0, pinky: 0, thumbFold: 0, pinch: 0 };
const PINCH = { pinch: 1, index: 0.5 };
const FIST = { index: 1, middle: 1, ring: 1, pinky: 1, thumbFold: 1, pinch: 0 };
const RELAX = { index: 0.35, middle: 0.45, ring: 0.5, pinky: 0.55, thumbFold: 0.4, pinch: 0 };

// How real people pinch: the other three fingers loosely curl while thumb meets index.
const CURLED = { index: 0.45, middle: 0.75, ring: 0.85, pinky: 0.9, thumbFold: 0.4, pinch: 0 };
const MID = { pinch: 1, pinchTo: 1, index: 0.15, middle: 0.55, ring: 0.45, pinky: 0.45 };
const PINKY = { pinch: 1, pinchTo: 3, index: 0.15, middle: 0.25, ring: 0.55, pinky: 0.8 };

export const timelines = {
  /** Real-world pinch: other fingers curled, the thumb only nearly touches (85% closed), one click per loop. */
  'pinch-curled': {
    duration: 4,
    at: (t) => [kf(t, [[0, { ...CURLED, y: -2 }], [1.4, { ...CURLED, y: -2 }], [1.75, { ...CURLED, ...PINCH, pinch: 0.85, y: -2 }], [2.3, { ...CURLED, ...PINCH, pinch: 0.85, y: -2 }], [2.65, { ...CURLED, y: -2 }], [4, { ...CURLED, y: -2 }]])],
  },
  /** Thumb meets the middle finger: right click. */
  'right-click': {
    duration: 4,
    at: (t) => [kf(t, [[0, { ...RELAX, y: -2 }], [1.4, { ...RELAX, y: -2 }], [1.75, { ...RELAX, ...MID, y: -2 }], [2.4, { ...RELAX, ...MID, y: -2 }], [2.75, { ...RELAX, y: -2 }], [4, { ...RELAX, y: -2 }]])],
  },
  /** Thumb meets the pinky, hand rises (zoom in) then lowers, release. */
  'pinky-zoom': {
    duration: 5,
    at: (t) => [kf(t, [[0, { ...RELAX, y: -4 }], [1.0, { ...RELAX, y: -4 }], [1.35, { ...RELAX, ...PINKY, y: -4 }], [1.6, { ...RELAX, ...PINKY, y: -4 }], [2.6, { ...RELAX, ...PINKY, y: 5 }], [2.9, { ...RELAX, ...PINKY, y: 5 }], [3.4, { ...RELAX, y: 5 }], [5, { ...RELAX, y: -4 }]])],
  },
  /** A lazy flick: relaxed hand, shorter and slower than the textbook one. Should still swipe. */
  'swipe-lazy': {
    duration: 3,
    at: (t) => [kf(t, [[0, { ...RELAX, index: 0.15, middle: 0.2, ring: 0.25, pinky: 0.3, x: 5, y: -2 }], [1.0, { ...RELAX, index: 0.15, middle: 0.2, ring: 0.25, pinky: 0.3, x: 5, y: -2 }], [1.35, { ...RELAX, index: 0.15, middle: 0.2, ring: 0.25, pinky: 0.3, x: -5, y: -2 }], [2.2, { ...RELAX, index: 0.15, middle: 0.2, ring: 0.25, pinky: 0.3, x: -5, y: -2 }], [3, { ...RELAX, index: 0.15, middle: 0.2, ring: 0.25, pinky: 0.3, x: 5, y: -2 }]])],
  },
  /** Fist closes, drags down then up (scroll), opens. Used by the desktop app's fist scroll. */
  'fist-scroll': {
    duration: 5,
    at: (t) => [kf(t, [[0, { ...RELAX, y: -6 }], [0.8, { ...RELAX, y: -6 }], [1.1, { ...FIST, y: -6 }], [1.4, { ...FIST, y: -6 }], [2.3, { ...FIST, y: 5 }], [2.5, { ...FIST, y: 5 }], [3.4, { ...FIST, y: -6 }], [3.6, { ...FIST, y: -6 }], [3.9, { ...RELAX, y: -6 }], [5, { ...RELAX, y: -6 }]])],
  },
  /** Hand held still in the middle, one pinch-click per loop. */
  'pinch-click': {
    duration: 4,
    at: (t) => [kf(t, [[0, { ...RELAX, y: -2 }], [1.4, { ...RELAX, y: -2 }], [1.75, { ...RELAX, ...PINCH, y: -2 }], [2.45, { ...RELAX, ...PINCH, y: -2 }], [2.8, { ...RELAX, y: -2 }], [4, { ...RELAX, y: -2 }]])],
  },
  /** Open palm moving slowly up then down: palm scroll. */
  'palm-scroll': {
    duration: 4,
    at: (t) => [kf(t, [[0, { ...OPEN, y: -8 }], [0.8, { ...OPEN, y: -8 }], [2.2, { ...OPEN, y: 4 }], [2.6, { ...OPEN, y: 4 }], [3.6, { ...OPEN, y: -8 }], [4, { ...OPEN, y: -8 }]])],
  },
  /** Fast flick right-to-left in image space = swipe right in mirrored screen space, then rest. */
  'swipe': {
    duration: 3,
    at: (t) => [kf(t, [[0, { ...OPEN, x: 8, y: -2 }], [1.0, { ...OPEN, x: 8, y: -2 }], [1.25, { ...OPEN, x: -9, y: -2 }], [2.2, { ...OPEN, x: -9, y: -2 }], [3, { ...OPEN, x: 8, y: -2 }]])],
  },
  /** Pinch, drag to the right of the screen, release. */
  'pinch-drag': {
    duration: 5,
    at: (t) => [kf(t, [[0, { ...RELAX, x: 6, y: -2 }], [1.2, { ...RELAX, x: 6, y: -2 }], [1.5, { ...RELAX, ...PINCH, x: 6, y: -2 }], [1.8, { ...RELAX, ...PINCH, x: 6, y: -2 }], [3.0, { ...RELAX, ...PINCH, x: -6, y: -2 }], [3.3, { ...RELAX, ...PINCH, x: -6, y: -2 }], [3.6, { ...RELAX, x: -6, y: -2 }], [4.2, { ...RELAX, x: -6, y: -2 }], [5, { ...RELAX, x: 6, y: -2 }]])],
  },
  /** Make a fist, hold, release. */
  'fist': {
    duration: 3,
    at: (t) => [kf(t, [[0, { ...OPEN, y: -2 }], [0.8, { ...OPEN, y: -2 }], [1.1, { ...FIST, y: -2 }], [2.0, { ...FIST, y: -2 }], [2.3, { ...OPEN, y: -2 }], [3, { ...OPEN, y: -2 }]])],
  },
  /** Two hands pinch, then spread apart (scale up) and come back. */
  'two-hand': {
    duration: 5,
    at: (t) => {
      const k = kf(t, [[0, { d: 7, p: 0 }], [1.0, { d: 7, p: 0 }], [1.3, { d: 7, p: 1 }], [1.6, { d: 7, p: 1 }], [3.0, { d: 15, p: 1 }], [3.4, { d: 15, p: 1 }], [3.7, { d: 15, p: 0 }], [5, { d: 7, p: 0 }]]);
      const base = { ...RELAX, pinch: k.p, index: 0.5 * k.p + 0.18 * (1 - k.p), y: -3, scale: 0.8 };
      return [{ ...base, x: -k.d, side: 'right' }, { ...base, x: k.d, side: 'left' }];
    },
  },
};

/** Long, cinematic performance for the demo e2e and hero GIF. */
timelines.showreel = {
  duration: 18,
  // 3 s idle lead-in absorbs camera + model start-up, so the performance starts after tracking is live.
  at: (t0) => {
    const t = Math.max(0, t0 - 3);
    const main = kf(t, [
      [0, { ...RELAX, x: 0, y: -2 }],
      [1.3, { ...RELAX, x: 0, y: -2 }],
      [1.6, { ...RELAX, ...PINCH, x: 0, y: -2 }],
      [1.9, { ...RELAX, ...PINCH, x: 0, y: -2 }],
      [3.1, { ...RELAX, ...PINCH, x: -7, y: -9 }],
      [3.4, { ...RELAX, ...PINCH, x: -7, y: -9 }],
      [3.7, { ...RELAX, x: -7, y: -9 }],
      [4.4, { ...OPEN, x: -2, y: -1 }],
      [5.5, { ...OPEN, x: 8, y: -1 }],
      [6.0, { ...OPEN, x: 8, y: -1 }],
      [6.5, { ...OPEN, x: -10, y: -1 }],
      [7.2, { ...RELAX, x: -6, y: -3, scale: 0.85 }],
      [8.0, { ...RELAX, x: -7, y: -3, scale: 0.8 }],
      [8.4, { ...RELAX, ...PINCH, x: -7, y: -3, scale: 0.8 }],
      [8.7, { ...RELAX, ...PINCH, x: -7, y: -3, scale: 0.8 }],
      [10.3, { ...RELAX, ...PINCH, x: -14, y: -1, scale: 0.8 }],
      [10.8, { ...RELAX, ...PINCH, x: -14, y: -1, scale: 0.8 }],
      [11.1, { ...RELAX, x: -12, y: -2, scale: 0.8 }],
      [12.2, { ...RELAX, x: 0, y: -2 }],
      [12.8, { ...FIST, x: 0, y: -2 }],
      [13.6, { ...FIST, x: 0, y: -2 }],
      [14.2, { ...RELAX, x: 0, y: -2 }],
      [15, { ...RELAX, x: 0, y: -2 }],
    ]);
    if (t < 7.6 || t > 11.4) return [main];
    const other = kf(t, [
      [7.6, { ...RELAX, x: 8, y: -3, scale: 0.8 }],
      [8.0, { ...RELAX, x: 7, y: -3, scale: 0.8 }],
      [8.4, { ...RELAX, ...PINCH, x: 7, y: -3, scale: 0.8 }],
      [8.7, { ...RELAX, ...PINCH, x: 7, y: -3, scale: 0.8 }],
      [10.3, { ...RELAX, ...PINCH, x: 14, y: -5, scale: 0.8 }],
      [10.8, { ...RELAX, ...PINCH, x: 14, y: -5, scale: 0.8 }],
      [11.1, { ...RELAX, x: 12, y: -4, scale: 0.8 }],
      [11.4, { ...RELAX, x: 18, y: -4, scale: 0.8 }],
    ]);
    return [main, { ...other, side: 'left' }];
  },
};

/** Calibration sweep (debug only): pinch held with different index curls. */
timelines.calib = {
  duration: 10,
  at: (t) => {
    const step = Math.floor(t / 1.25);
    const curls = [0, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0];
    return [{ ...RELAX, y: -2, pinch: step === 0 || step === 7 ? 0 : 1, index: curls[step] }];
  },
};

/**
 * Desktop app hero film (tools/desktop-film): point, click, drag, right click, click a menu item, fist scroll, hand away.
 * 2 s lead-in so tracking and the rest guard are settled before filming starts.
 */
timelines.desktopreel = {
  duration: 17,
  at: (t0) => {
    const t = t0 - 2;
    if (t > 13.4) return [];
    return [kf(Math.max(0, t), [
      [0, { ...RELAX, x: 0, y: -2 }],
      [0.3, { ...RELAX, x: 0, y: -2 }],
      [1.0, { ...RELAX, x: 3.5, y: -6.5 }],
      [1.55, { ...RELAX, x: 3.5, y: -6.5 }],
      [1.85, { ...RELAX, ...PINCH, x: 3.5, y: -6.5 }],
      [2.15, { ...RELAX, ...PINCH, x: 3.5, y: -6.5 }],
      [2.3, { ...RELAX, x: 3.5, y: -6.5 }],
      [2.8, { ...RELAX, x: 4.5, y: -1.0 }],
      [3.2, { ...RELAX, x: 4.5, y: -1.0 }],
      [3.5, { ...RELAX, ...PINCH, x: 4.5, y: -1.0 }],
      [3.75, { ...RELAX, ...PINCH, x: 4.5, y: -1.0 }],
      [4.9, { ...RELAX, ...PINCH, x: 8.5, y: -4.5 }],
      [5.1, { ...RELAX, ...PINCH, x: 8.5, y: -4.5 }],
      [5.4, { ...RELAX, x: 8.5, y: -4.5 }],
      [6.0, { ...RELAX, x: 2.2, y: 0 }],
      [6.4, { ...RELAX, x: 2.2, y: 0 }],
      [6.75, { ...RELAX, ...MID, x: 2.2, y: 0 }],
      [7.05, { ...RELAX, ...MID, x: 2.2, y: 0 }],
      [7.35, { ...RELAX, x: 2.2, y: 0 }],
      [7.9, { ...RELAX, x: 1.8, y: -0.7 }],
      [8.1, { ...RELAX, x: 1.8, y: -0.7 }],
      [8.4, { ...RELAX, ...PINCH, x: 1.8, y: -0.7 }],
      [8.6, { ...RELAX, ...PINCH, x: 1.8, y: -0.7 }],
      [8.85, { ...RELAX, x: 1.8, y: -0.7 }],
      [9.5, { ...RELAX, x: -5.3, y: -2.4 }],
      [9.9, { ...RELAX, x: -5.3, y: -2.4 }],
      [10.2, { ...FIST, x: -5.3, y: -2.4 }],
      [10.4, { ...FIST, x: -5.3, y: -2.4 }],
      [11.3, { ...FIST, x: -5.3, y: 3.6 }],
      [11.5, { ...FIST, x: -5.3, y: 3.6 }],
      [12.0, { ...RELAX, x: -5.3, y: 3.6 }],
      [12.4, { ...RELAX, x: -5.3, y: 2.6 }],
      [13.4, { ...RELAX, x: -5.3, y: -24 }],
    ])];
  },
};
