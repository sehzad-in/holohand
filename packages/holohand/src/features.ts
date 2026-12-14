import type { Landmark } from './types';

/** MediaPipe hand landmark indices. */
export const WRIST = 0, THUMB_TIP = 4, INDEX_MCP = 5, INDEX_TIP = 8, MIDDLE_MCP = 9, RING_MCP = 13, PINKY_MCP = 17;
const TIPS = [8, 12, 16, 20];
const PIPS = [6, 10, 14, 18];

export interface HandFeatures {
  /** Wrist to middle-finger knuckle distance (aspect corrected), the scale reference. */
  palm: number;
  /** Thumb-tip to index-tip distance divided by palm size. */
  pinchRatio: number;
  /** Per finger (index..pinky): tip-to-wrist distance divided by palm size. ~2 open, ~1 curled. */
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

const dist = (a: Landmark, b: Landmark, aspect: number) =>
  Math.hypot((a.x - b.x) * aspect, a.y - b.y, (a.z - b.z) * aspect);

export function features(lm: Landmark[], aspect = 4 / 3): HandFeatures {
  const palm = Math.max(1e-4, dist(lm[WRIST], lm[MIDDLE_MCP], aspect));
  const pinchRatio = dist(lm[THUMB_TIP], lm[INDEX_TIP], aspect) / palm;
  const ext = TIPS.map((t, i) => {
    // Use the larger of tip and PIP distance so a finger pointing at the camera still reads as extended-ish.
    const tip = dist(lm[t], lm[WRIST], aspect);
    const pip = dist(lm[PIPS[i]], lm[WRIST], aspect);
    return Math.max(tip, pip * 0.95) / palm;
  });
  const thumbExt = dist(lm[THUMB_TIP], lm[PINKY_MCP], aspect) / palm;
  const pc = [WRIST, INDEX_MCP, MIDDLE_MCP, RING_MCP, PINKY_MCP];
  let cx = 0, cy = 0;
  for (const i of pc) { cx += lm[i].x; cy += lm[i].y; }
  cx /= pc.length; cy /= pc.length;
  // Cursor anchor: index + middle knuckles. They barely move when fingers flex, so pinching doesn't drag the cursor.
  const ax = (lm[INDEX_MCP].x + lm[MIDDLE_MCP].x) / 2, ay = (lm[INDEX_MCP].y + lm[MIDDLE_MCP].y) / 2;
  return { palm, pinchRatio, ext, thumbExt, cx, cy, ax, ay };
}

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Raw (undebounced) pose classification with a small hysteresis band supplied by the caller. */
export function classify(f: HandFeatures, pinchThreshold: number): 'pinch' | 'fist' | 'open' | 'point' | 'relaxed' {
  const [i, m, r, p] = f.ext;
  const curled = (e: number) => e < 1.3;
  const extended = (e: number) => e > 1.65;
  const othersCurled = curled(m) && curled(r) && curled(p);
  // A fist also brings thumb near index: only treat as pinch when the other fingers are not all curled.
  if (f.pinchRatio < pinchThreshold && !othersCurled) return 'pinch';
  if (othersCurled && curled(i)) return 'fist';
  if (extended(i) && othersCurled) return 'point';
  if (extended(i) && extended(m) && extended(r) && extended(p) && f.thumbExt > 1.0 && f.pinchRatio > 0.7) return 'open';
  return 'relaxed';
}
