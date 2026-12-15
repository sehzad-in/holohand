/**
 * Desktop-specific motion gestures, computed from the raw palm track (not the cursor):
 *
 *   FistScroll: close your hand into a fist to grab the page; it follows the fist like a touchscreen, in any direction.
 *               Slow moves are precise, fast moves go further, and opening the hand flings it with momentum.
 *   Flick:      a quick sideways (or up/down) brush with a flat hand. Detected from palm velocity over the last
 *               few frames, so it fires mid-stroke instead of waiting for the hand to stop.
 *
 * Both are pure: feed them samples, read their outputs. Units are palm lengths, so distance to the camera doesn't matter.
 */

import type { FlickDir } from '../shared/types';
export type { FlickDir };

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
  /** Palm facing direction (unit normal, pointing at the camera), image x / y components. */
  nx?: number;
  ny?: number;
  /** How squarely the palm faces the camera: 1 = facing it, 0 = edge-on. */
  nz?: number;
}

export interface ScrollTuning {
  /** Wheel units (120 = one notch) per palm length of fist travel at slow speed. */
  base: number;
  /** Natural: the page follows the fist. */
  natural: boolean;
}

export interface Wheel { dx: number; dy: number }

/** Travel (palm lengths) before a grab decides whether it is an up/down, sideways or free (diagonal) scroll. */
const AXIS_DECIDE = 0.12;
/** A pause this long inside one grab lets the next move pick its axis again. */
const AXIS_RESET_MS = 350;

/**
 * Two-axis fist scroll. Up/down is the common case, so a mostly vertical move is locked to vertical (a wobbly wrist
 * never scrolls a wide page sideways); same for mostly horizontal; a clearly diagonal move pans freely.
 */
export class FistScroll {
  active = false;
  private last: HandSample | null = null;
  private hist: { t: number; x: number; y: number }[] = [];
  momentum = { x: 0, y: 0 };
  private momT = 0;
  private axis: 'x' | 'y' | 'xy' | null = null;
  private travel = { x: 0, y: 0 };
  private lastMoveT = 0;

  get gliding() { return !!(this.momentum.x || this.momentum.y); }

  /**
   * Returns wheel units to scroll this frame. dy > 0 = wheel up (content moves down);
   * dx > 0 = wheel right (content moves left).
   */
  update(s: HandSample | null, fist: boolean, tune: ScrollTuning): Wheel {
    const none = { dx: 0, dy: 0 };
    if (!s) { this.release(0, false); return none; }
    if (fist && !this.active) {
      this.active = true;
      this.last = s;
      this.hist = [];
      this.momentum = { x: 0, y: 0 };
      this.axis = null;
      this.travel = { x: 0, y: 0 };
      this.lastMoveT = s.t;
      return none;
    }
    if (!fist) {
      if (this.active) this.release(s.t, true);
      return none;
    }
    const l = this.last!;
    this.last = s;
    const dt = Math.max(1, s.t - l.t);
    const size = (s.size + l.size) / 2;
    // Palm lengths. Image x is not mirrored: the user's right is image left, so flip it to screen space.
    const mx = (-(s.x - l.x) * s.aspect) / size, my = (s.y - l.y) / size;
    const mag = Math.hypot(mx, my);
    if (mag < 0.004) { // tracker noise while holding still
      if (s.t - this.lastMoveT > AXIS_RESET_MS) { this.axis = null; this.travel = { x: 0, y: 0 }; }
      return none;
    }
    this.lastMoveT = s.t;
    if (!this.axis) {
      this.travel.x += mx; this.travel.y += my;
      const ax = Math.abs(this.travel.x), ay = Math.abs(this.travel.y);
      if (Math.max(ax, ay) < AXIS_DECIDE) return none; // a few frames to see where the fist is going
      this.axis = ay > ax * 1.7 ? 'y' : ax > ay * 1.7 ? 'x' : 'xy';
      // Pay out the travel that was held back while deciding, so the start doesn't feel sticky.
      return this.out(this.axis === 'y' ? 0 : this.travel.x, this.axis === 'x' ? 0 : this.travel.y, dt, s.t, tune, true);
    }
    return this.out(this.axis === 'y' ? 0 : mx, this.axis === 'x' ? 0 : my, dt, s.t, tune, false);
  }

  private out(mx: number, my: number, dt: number, t: number, tune: ScrollTuning, flat: boolean): Wheel {
    const speed = Math.hypot(mx, my) / (dt / 1000); // palm lengths per second
    // Pointer-acceleration style curve: 1x when slow (precise), up to ~4x for a fast pull.
    const gain = flat ? 1 : 1 + Math.min(3, Math.pow(speed / 2.5, 1.4));
    const sign = tune.natural ? 1 : -1;
    // Natural: fist down → content down → wheel up (+dy). Fist right → content right → wheel left (−dx).
    const w = { dx: -mx * tune.base * gain * sign, dy: my * tune.base * gain * sign };
    this.hist.push({ t, x: w.dx, y: w.dy });
    while (this.hist.length && t - this.hist[0].t > 160) this.hist.shift();
    return w;
  }

  private release(t: number, fling: boolean) {
    this.active = false;
    this.last = null;
    // Fling with the speed of the last ~150 ms (ignores the frame where the fingers open).
    const span = this.hist.length > 1 ? this.hist[this.hist.length - 1].t - this.hist[0].t : 0;
    const vx = span > 30 ? this.hist.reduce((a, h) => a + h.x, 0) / span : 0;
    const vy = span > 30 ? this.hist.reduce((a, h) => a + h.y, 0) / span : 0;
    const go = fling && Math.hypot(vx, vy) > 0.35;
    this.momentum = go ? { x: vx * 0.9, y: vy * 0.9 } : { x: 0, y: 0 };
    this.momT = t;
    this.hist = [];
  }

  /** Momentum after release: wheel units for this animation frame. */
  glide(now: number): Wheel {
    if (!this.gliding || this.active) return { dx: 0, dy: 0 };
    const dt = Math.min(50, Math.max(0, now - this.momT));
    this.momT = now;
    const out = { dx: this.momentum.x * dt, dy: this.momentum.y * dt };
    const k = Math.pow(0.94, dt / 16);
    this.momentum.x *= k; this.momentum.y *= k;
    if (Math.hypot(this.momentum.x, this.momentum.y) < 0.05) this.momentum = { x: 0, y: 0 };
    return out;
  }

  stop() { this.active = false; this.momentum = { x: 0, y: 0 }; this.hist = []; this.last = null; this.axis = null; }
}

/**
 * Palm aiming: tilting the palm swings the cursor, like a flashlight projecting from the palm.
 * Uses the palm's facing direction (normal of the wrist / index-knuckle / pinky-knuckle triangle), relative to how
 * the hand was held when it appeared, so any comfortable resting pose is "straight ahead".
 */
const DEAD = 0.05;
export class PalmAim {
  private base: { x: number; y: number } | null = null;
  private f = { x: 0, y: 0 };
  private t = 0;
  /** Current offset in screen fractions (x right, y down). */
  offset = { x: 0, y: 0 };

  /** `hold` = keep the current offset (pinching, dragging, scrolling): the hand's shape changes there, not its aim. */
  update(s: HandSample | null, hold: boolean, gain: number): { x: number; y: number } {
    if (!s || s.nx === undefined || s.ny === undefined) { this.reset(); return this.offset; }
    const dt = this.t ? Math.min(100, Math.max(1, s.t - this.t)) : 16;
    this.t = s.t;
    if (!this.base) { this.base = { x: s.nx, y: s.ny }; this.f = { x: s.nx, y: s.ny }; }
    // The normal is noisier than the palm position: smooth it harder (~110 ms), more when it barely moves.
    const d = Math.hypot(s.nx - this.f.x, s.ny - this.f.y);
    const tau = d > 0.06 ? 60 : 140;
    const k = 1 - Math.exp(-dt / tau);
    this.f.x += (s.nx - this.f.x) * k;
    this.f.y += (s.ny - this.f.y) * k;
    if (hold) {
      // While the aim is frozen the baseline follows the hand, so letting go causes no jump.
      const g = Math.max(1e-6, gain);
      const unsoft = (o: number) => (o ? Math.sign(o) * (Math.abs(o) / g + DEAD) : 0);
      this.base = { x: this.f.x + unsoft(this.offset.x), y: this.f.y - unsoft(this.offset.y) };
      return this.offset;
    }
    // Soft dead zone (~3°): resting tremor doesn't wiggle the aim.
    const soft = (v: number) => Math.sign(v) * Math.max(0, Math.abs(v) - DEAD);
    // Mirror x: palm turned toward the user's right (image left, −x) aims right.
    this.offset = { x: -soft(this.f.x - this.base.x) * gain, y: soft(this.f.y - this.base.y) * gain };
    return this.offset;
  }

  reset() { this.base = null; this.t = 0; this.offset = { x: 0, y: 0 }; }
}

/**
 * Steadiness: a hysteresis ("dragged anchor") filter. The cursor only moves once the hand target leaves a small circle
 * around it, then trails the target by that radius. Resting tremor smaller than the circle never reaches the screen,
 * while real moves pass straight through with no added delay.
 */
export class Steady {
  private p: { x: number; y: number } | null = null;
  /** `r` in screen fractions; `aspect` = screen width / height, so the circle is round on screen. */
  apply(x: number, y: number, r: number, aspect: number): { x: number; y: number } {
    if (!this.p || r <= 0) { this.p = { x, y }; return { x, y }; }
    const dx = (x - this.p.x) * aspect, dy = y - this.p.y, d = Math.hypot(dx, dy);
    if (d > r) {
      const k = (d - r) / d;
      this.p = { x: this.p.x + (dx * k) / aspect, y: this.p.y + dy * k };
    }
    return { ...this.p };
  }
  /** Jump straight to a point (hand found, end of a scroll glide). */
  set(x: number, y: number) { this.p = { x, y }; }
  reset() { this.p = null; }
}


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
  // Palm normal from wrist → index knuckle × wrist → pinky knuckle, in a space where x, y and z share one scale.
  // MediaPipe's z is relative depth on roughly the scale of x (image width), and smaller z = nearer the camera.
  const P = (i: number) => ({ x: lm[i].x * aspect, y: lm[i].y, z: (lm[i].z ?? 0) * aspect });
  const o = P(W), a = P(5), b = P(17);
  const ux = a.x - o.x, uy = a.y - o.y, uz = a.z - o.z, vx = b.x - o.x, vy = b.y - o.y, vz = b.z - o.z;
  let cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  const n = Math.hypot(cx, cy, cz) || 1;
  if (cz > 0) { cx = -cx; cy = -cy; cz = -cz; } // the side facing the camera, whichever hand it is
  return { t, x: x / 5, y: y / 5, size: Math.max(1e-3, dist(lm[W], lm[9])), aspect, straight, nx: cx / n, ny: cy / n, nz: -cz / n };
}
