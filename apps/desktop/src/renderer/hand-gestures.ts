/**
 * Desktop-specific motion gestures, computed from the raw palm track (not the cursor):
 *
 *   FistScroll: close your hand into a fist to grab the page; it follows the fist like a touchscreen.
 *               Slow moves are precise, fast moves go further, and opening the hand flings it with momentum.
 *   Flick:      a quick sideways (or up/down) brush with a flat hand. Detected from palm velocity over the last
 *               few frames, so it fires mid-stroke instead of waiting for the hand to stop.
 *
 * Both are pure: feed them samples, read their outputs. Units are palm lengths, so distance to the camera doesn't matter.
 */

export interface HandSample {
  t: number;
  /** Palm centre in image space (0..1, not mirrored). */
  x: number;
  y: number;
  /** Palm length (wrist → middle knuckle), image units, aspect corrected. */
  size: number;
  /** Camera aspect (w/h), to measure x in the same units as y. */
  aspect: number;
  /** Number of straight fingers (index..pinky). */
  straight: number;
}

export interface ScrollTuning {
  /** Wheel units (120 = one notch) per palm length of fist travel at slow speed. */
  base: number;
  /** Natural: the page follows the fist. */
  natural: boolean;
}

export class FistScroll {
  active = false;
  private last: HandSample | null = null;
  private vel = 0; // wheel units per ms, smoothed
  private hist: { t: number; y: number }[] = [];
  momentum = 0;
  private momT = 0;

  /** Returns wheel units to scroll this frame (positive = wheel up / content moves down). */
  update(s: HandSample | null, fist: boolean, tune: ScrollTuning): number {
    if (!s) { this.release(0, false); return 0; }
    if (fist && !this.active) {
      this.active = true;
      this.last = s;
      this.hist = [{ t: s.t, y: s.y / s.size }];
      this.momentum = 0;
      return 0;
    }
    if (!fist) {
      if (this.active) this.release(s.t, true);
      return 0;
    }
    const l = this.last!;
    this.last = s;
    const dt = Math.max(1, s.t - l.t);
    const size = (s.size + l.size) / 2;
    const d = (s.y - l.y) / size; // palm lengths, + = down
    if (Math.abs(d) < 0.004) return 0; // tracker noise while holding still
    const speed = Math.abs(d) / (dt / 1000); // palm lengths per second
    // Pointer-acceleration style curve: 1x when slow (precise), up to ~4x for a fast pull.
    const gain = 1 + Math.min(3, Math.pow(speed / 2.5, 1.4));
    const units = d * tune.base * gain * (tune.natural ? 1 : -1);
    this.hist.push({ t: s.t, y: units });
    while (this.hist.length && s.t - this.hist[0].t > 160) this.hist.shift();
    this.vel = this.vel * 0.4 + (units / dt) * 0.6;
    return units;
  }

  private release(t: number, fling: boolean) {
    this.active = false;
    this.last = null;
    // Fling with the speed of the last ~150 ms (ignores the frame where the fingers open).
    const sum = this.hist.reduce((a, h) => a + h.y, 0);
    const span = this.hist.length > 1 ? this.hist[this.hist.length - 1].t - this.hist[0].t : 0;
    const v = span > 30 ? sum / span : 0;
    this.momentum = fling && Math.abs(v) > 0.35 ? v * 0.9 : 0;
    this.momT = t;
    this.hist = [];
    this.vel = 0;
  }

  /** Momentum after release: wheel units for this animation frame. */
  glide(now: number): number {
    if (!this.momentum || this.active) return 0;
    const dt = Math.min(50, Math.max(0, now - this.momT));
    this.momT = now;
    const out = this.momentum * dt;
    this.momentum *= Math.pow(0.94, dt / 16);
    if (Math.abs(this.momentum) < 0.05) this.momentum = 0;
    return out;
  }

  stop() { this.active = false; this.momentum = 0; this.hist = []; this.last = null; }
}

export type FlickDir = 'left' | 'right' | 'up' | 'down';

export interface FlickTuning {
  /** 0..1: higher = shorter, slower flicks count. */
  sensitivity: number;
}

export class Flick {
  private hist: HandSample[] = [];
  private cooldownUntil = 0;
  private lastDir: { t: number; dir: FlickDir } | null = null;

  /** Feed one frame. `blocked` = pinching, fist or dragging. Returns a direction when a flick completes. */
  update(s: HandSample | null, blocked: boolean, mirror: boolean, tune: FlickTuning): FlickDir | null {
    if (!s || blocked) { this.hist = []; return null; }
    this.hist.push(s);
    while (this.hist.length && s.t - this.hist[0].t > 320) this.hist.shift();
    if (s.t < this.cooldownUntil || this.hist.length < 3) return null;
    const k = Math.min(1, Math.max(0, tune.sensitivity));
    const needDist = 1.05 - 0.45 * k; // palm lengths: 1.05 (firm) .. 0.6 (hair trigger)
    const needSpeed = 4.2 - 1.8 * k; // palm lengths / s
    // A flick is made with a flat-ish hand: at least 3 straight fingers at its start.
    for (let i = 0; i < this.hist.length - 2; i++) {
      const a = this.hist[i];
      if (a.straight < 3) continue;
      const size = (a.size + s.size) / 2;
      const dx = ((s.x - a.x) * s.aspect) / size, dy = (s.y - a.y) / size;
      const adx = Math.abs(dx), ady = Math.abs(dy), d = Math.max(adx, ady);
      const secs = Math.max(0.033, (s.t - a.t) / 1000);
      if (d < needDist || d / secs < needSpeed || d < 1.5 * Math.min(adx, ady)) continue;
      let dir: FlickDir = adx > ady ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      if (mirror && (dir === 'left' || dir === 'right')) dir = dir === 'left' ? 'right' : 'left';
      const opposite = { left: 'right', right: 'left', up: 'down', down: 'up' }[dir];
      this.hist = [];
      this.cooldownUntil = s.t + 380;
      // The hand coming back after a flick is not a flick the other way.
      if (this.lastDir && s.t - this.lastDir.t < 900 && this.lastDir.dir === opposite) { this.lastDir = null; return null; }
      this.lastDir = { t: s.t, dir };
      return dir;
    }
    return null;
  }

  reset() { this.hist = []; }
}

/** Palm sample from 21 MediaPipe landmarks. */
export function palmSample(lm: { x: number; y: number; z?: number }[], t: number, aspect: number): HandSample {
  const W = 0, MCP = [5, 9, 13, 17], PIP = [6, 10, 14, 18], TIP = [8, 12, 16, 20];
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  let x = lm[W].x, y = lm[W].y;
  for (const i of MCP) { x += lm[i].x; y += lm[i].y; }
  let straight = 0;
  for (let f = 0; f < 4; f++) if (dist(lm[TIP[f]], lm[W]) / Math.max(1e-4, dist(lm[PIP[f]], lm[W])) > 1.18) straight++;
  return { t, x: x / 5, y: y / 5, size: Math.max(1e-3, dist(lm[W], lm[9])), aspect, straight };
}
