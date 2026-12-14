import type { Landmark } from './types';

/** MediaPipe hand landmark indices. */
export const WRIST = 0, THUMB_TIP = 4, INDEX_MCP = 5, INDEX_TIP = 8, MIDDLE_MCP = 9, RING_MCP = 13, PINKY_MCP = 17;
const TIPS = [8, 12, 16, 20];
// Thumb-to-tip ratio (over palm size) for a relaxed hand and for touching tips, per finger, as MediaPipe reports
// them. Fingers further from the thumb sit further away at rest and read further apart even when touching.
const OPEN = [1.1, 1.2, 1.3, 1.4];
const SHUT = [0.32, 0.4, 0.45, 0.5];
const PIPS = [6, 10, 14, 18];

export interface HandFeatures {
  /** Wrist to middle-finger knuckle distance (aspect corrected), the scale reference. */
  palm: number;
  /** Thumb-tip to index-tip distance divided by palm size. */
  pinchRatio: number;
  /** Closure 0..1 of the thumb with each fingertip (index, middle, ring, pinky). 1 = touching. */
  close: number[];
  /** Per finger (index..pinky): tip-to-wrist over PIP-to-wrist distance. ~1.35 straight, <1 curled. */
  ext: number[];
  /** Thumb tip distance from the pinky knuckle divided by palm size (thumb spread). */
  thumbExt: number;
  /** Palm centre (image space, not mirrored). */
  cx: number;
  cy: number;
  /** Cursor anchor (image space): midpoint of index and middle knuckles. */
  ax: number;
  ay: number;
}

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

const dist = (a: Landmark, b: Landmark, aspect: number) =>
  Math.hypot((a.x - b.x) * aspect, a.y - b.y, (a.z - b.z) * aspect);

export function features(lm: Landmark[], aspect = 4 / 3): HandFeatures {
  const palm = Math.max(1e-4, dist(lm[WRIST], lm[MIDDLE_MCP], aspect));
  const pinchRatio = dist(lm[THUMB_TIP], lm[INDEX_TIP], aspect) / palm;
  // Finger extension = tip-to-wrist / PIP-to-wrist. Scale free: ~1.35 straight, <1 curled into the palm.
  const ext = TIPS.map((t, i) => dist(lm[t], lm[WRIST], aspect) / Math.max(1e-4, dist(lm[PIPS[i]], lm[WRIST], aspect)));
  const close = TIPS.map((t, i) => clamp((OPEN[i] - dist(lm[THUMB_TIP], lm[t], aspect) / palm) / (OPEN[i] - SHUT[i]), 0, 1.2));
  const thumbExt = dist(lm[THUMB_TIP], lm[PINKY_MCP], aspect) / palm;
  const pc = [WRIST, INDEX_MCP, MIDDLE_MCP, RING_MCP, PINKY_MCP];
  let cx = 0, cy = 0;
  for (const i of pc) { cx += lm[i].x; cy += lm[i].y; }
  cx /= pc.length; cy /= pc.length;
  // Cursor anchor: index + middle knuckles. They barely move when fingers flex, so pinching doesn't drag the cursor.
  const ax = (lm[INDEX_MCP].x + lm[MIDDLE_MCP].x) / 2, ay = (lm[INDEX_MCP].y + lm[MIDDLE_MCP].y) / 2;
  return { palm, pinchRatio, close, ext, thumbExt, cx, cy, ax, ay };
}


/** Which finger (0 index, 1 middle, 3 pinky) is closest to the thumb, given the enabled set; -1 if none. */
export function bestFinger(f: HandFeatures, enabled: boolean[] = [true, true, false, true]): number {
  let best = -1;
  for (let k = 0; k < 4; k++) if (enabled[k] && (best < 0 || f.close[k] > f.close[best])) best = k;
  return best;
}

/** Raw (undebounced) pose classification. `closeAt` is the closure a pinch needs; `finger` the one to test. */
export function classify(f: HandFeatures, closeAt: number, finger = 0): 'pinch' | 'fist' | 'open' | 'point' | 'relaxed' {
  const [i, m, r, p] = f.ext;
  const curled = (e: number) => e < 1.05;
  const othersCurled = curled(m) && curled(r) && curled(p);
  // People pinch with the other fingers loosely curled, so only a fully closed hand (index curled too) is a fist.
  if (othersCurled && curled(i)) return 'fist';
  if (finger >= 0 && f.close[finger] >= closeAt) return 'pinch';
  if (i > 1.2 && othersCurled) return 'point';
  if (i > 1.25 && m > 1.25 && r > 1.25 && p > 1.22 && f.thumbExt > 1.55 && f.pinchRatio > 0.85) return 'open';
  return 'relaxed';
}
