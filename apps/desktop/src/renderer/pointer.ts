/**
 * Pointer: turns the hand's target point into the cursor position. This is where steadiness and click accuracy live.
 *
 *   direct  : the screen is a map of the hand zone (hand at the top-left of the zone = cursor at the top-left).
 *             Default again since 1.0.1: the cursor is always where the hand is, like 0.3. Precise mode (0.5 to 1.0.0)
 *             let the cursor drift away from the hand and halved slow moves, which felt laggy and made edges hard.
 *   precise : mouse-like. The cursor moves by how much the hand moves, with pointer acceleration: slow moves are
 *             damped for precision, fast moves travel further. Lowering and raising the hand is like lifting a mouse.
 *
 * Both modes share three click-accuracy tricks (see docs/STEADINESS.md for the research behind them):
 *   1. Pre-pinch damping (precise mode only): while the fingers are closing in on the click threshold the cursor
 *      slows to 40 %. In direct mode it made the cursor trail the hand after every half-curl, so it is off there.
 *   2. Pinch-onset freeze: when the fingers close fast (a click on its way) the cursor stops for a moment (120 ms),
 *      so the twitch of the pinch never drags it off the button. The click lands where the cursor was when the
 *      closing began (pressPoint), which keeps clicks accurate without a long freeze.
 *   3. Speed-adaptive steadiness: a dead zone soaks up tremor while the hand is still and melts away as it speeds up,
 *      so a steady cursor costs no lag on real moves.
 *
 * Pure and DOM-free: feed frames, read positions. Units are screen fractions (0..1) and milliseconds.
 */
import { Steady } from './hand-gestures';

export type PointerMode = 'direct' | 'precise';

export interface PointerFrame {
  t: number;
  /** Absolute hand target on screen (0..1), already including the edge margin and palm aim. */
  x: number;
  y: number;
  /** Strongest pinch closure (0..1) and the closure at which a pinch fires. */
  closure: number;
  thr: number;
  /** The cursor must not move this frame (fist scroll parks it, a pinch is held, the hand is resting). */
  hold: boolean;
  /** A drag is in progress: the hand moves the cursor 1:1 with no click damping. */
  dragging: boolean;
}

export interface PointerTuning {
  mode: PointerMode;
  /** Extra gain for precise mode (from the sensitivity slider), ~0.5 .. 1.6. */
  gain: number;
  /** Steadiness dead-zone radius at rest, screen-height fraction. */
  steadyR: number;
  /** Screen width / height. */
  aspect: number;
  /** Precise-mode acceleration override: gain at slow and at fast speed (default 0.5 and 1.7). */
  accel?: { slow: number; fast: number };
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smoothstep = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

/** Closure speed (fraction per second) that means "a pinch is on its way". Relaxed curling is ~0.5/s; a click ~3–6/s. */
export const ONSET_RATE = 2;
/** Longest the cursor stays frozen for a pinch that never completes. Was 320 ms (1.0.0): long enough to feel stuck. */
export const FREEZE_MS = 120;
/** Closure band below the threshold where the cursor slows down. */
const DAMP_BAND = 0.3;
const DAMP_MIN = 0.4;
/** Closure speed (fraction / s) above which the fingers count as closing, for damping. */
const DAMP_RATE = 0.3;
/** Hand speed (screen heights / s) above which no pinch-onset freeze starts. */
const FAST_SWEEP = 1.5;
/** Precise mode acceleration: gain at slow and at fast hand speed (screen heights per second of target motion). */
const G_SLOW = 0.5, G_FAST = 1.7, V_SLOW = 0.15, V_FAST = 1.1;
/** Direct mode: how fast the cursor catches back up with the hand after a hold or damping. */
const CATCHUP_MS = 120;

export class Pointer {
  /** Cursor position before the steadiness filter. */
  private pos: { x: number; y: number } | null = null;
  /** Direct mode: pos = target + off. Holds and damping grow it; it decays back to 0. */
  private off = { x: 0, y: 0 };
  private last: { t: number; x: number; y: number; c: number } | null = null;
  /** Hand speed (screen heights / s) and closure speed (fraction / s), lightly smoothed. */
  speed = 0;
  closeRate = 0;
  private onset = -1;
  private onsetPos: { x: number; y: number } | null = null;
  private steady = new Steady();
  private trail: { t: number; x: number; y: number }[] = [];
  /** Latest output. */
  out = { x: 0.5, y: 0.5 };
  frozen = false;

  update(f: PointerFrame, tune: PointerTuning): { x: number; y: number } {
    const l = this.last;
    const dt = l ? clamp(f.t - l.t, 1, 120) : 33;
    const dX = l ? f.x - l.x : 0, dY = l ? f.y - l.y : 0;
    this.speed += ((Math.hypot(dX * tune.aspect, dY) / dt) * 1000 - this.speed) * 0.5;
    this.closeRate += ((l ? ((f.closure - l.c) / dt) * 1000 : 0) - this.closeRate) * 0.6;
    this.last = { t: f.t, x: f.x, y: f.y, c: f.closure };

    if (!this.pos) {
      this.pos = { x: f.x, y: f.y };
      this.off = { x: 0, y: 0 };
      this.steady.reset();
    }

    // --- Pinch onset: fingers closing fast toward the threshold. Freeze, and remember where the cursor was.
    // Not during a fast sweep: landmarks blur then, and a sweeping hand isn't about to click.
    if (!f.dragging && f.closure >= 0.3 && f.closure < f.thr + 0.1 && this.closeRate > ONSET_RATE && this.speed < FAST_SWEEP && this.onset < 0) {
      this.onset = f.t;
      this.onsetPos = this.pointAt(f.t - 2 * dt); // a frame or two back: the closing started before we saw the speed
    }
    if (this.onset >= 0 && (f.t - this.onset > FREEZE_MS || f.closure < 0.22 || f.dragging || this.speed > FAST_SWEEP)) { this.onset = -1; }
    this.frozen = this.onset >= 0;

    // --- How much of this frame's hand motion reaches the cursor.
    let k = 1;
    // Only while the fingers are actually closing: a hand that simply rests half-curled must not feel sluggish.
    // Precise mode only: in direct mode damping leaves the cursor trailing behind the hand until it catches up.
    if (tune.mode === 'precise' && !f.dragging && this.closeRate > DAMP_RATE) k = 1 - (1 - DAMP_MIN) * smoothstep(f.thr - DAMP_BAND, f.thr - 0.12, f.closure);
    if (f.hold || this.frozen) k = 0;

    if (tune.mode === 'precise') {
      const gs = tune.accel?.slow ?? G_SLOW, gf = tune.accel?.fast ?? G_FAST;
      const g = tune.gain * (gs + (gf - gs) * smoothstep(V_SLOW, V_FAST, this.speed));
      this.pos = { x: clamp(this.pos.x + dX * g * k, 0, 1), y: clamp(this.pos.y + dY * g * k, 0, 1) };
    } else {
      this.off.x += (k - 1) * dX;
      this.off.y += (k - 1) * dY;
      if (k === 1 && (this.off.x || this.off.y)) {
        const d = Math.exp(-dt / CATCHUP_MS);
        this.off.x *= d; this.off.y *= d;
        if (Math.hypot(this.off.x, this.off.y) < 1e-4) this.off = { x: 0, y: 0 };
      }
      this.pos = { x: clamp(f.x + this.off.x, 0, 1), y: clamp(f.y + this.off.y, 0, 1) };
    }

    // --- Steadiness: tremor dead zone at rest, gone once the hand really moves.
    const r = tune.steadyR * (1 - 0.85 * smoothstep(0.25, 1.0, this.speed));
    this.out = k === 0 ? { ...this.out } : this.steady.apply(this.pos.x, this.pos.y, r, tune.aspect);
    if (k === 0) this.steady.set(this.out.x, this.out.y);
    this.trail.push({ t: f.t, ...this.out });
    while (this.trail.length > 2 && f.t - this.trail[0].t > 600) this.trail.shift();
    return this.out;
  }

  /** Where a click that is starting now should land: where the cursor was before the fingers began to close. */
  pressPoint(t: number): { x: number; y: number } {
    if (this.onsetPos && this.onset >= 0) return { ...this.onsetPos };
    return this.pointAt(t - 100);
  }

  /** Cursor position at (or just after) time t, from the recent trail. */
  pointAt(t: number): { x: number; y: number } {
    for (const p of this.trail) if (p.t >= t) return { x: p.x, y: p.y };
    return { ...this.out };
  }

  /** Put the cursor somewhere without a jump on the next frame (click landed, real mouse moved). */
  jump(x: number, y: number) {
    if (this.pos && this.last) this.off = { x: x - this.last.x, y: y - this.last.y };
    this.pos = { x, y };
    this.out = { x, y };
    this.steady.set(x, y);
    this.trail = this.last ? [{ t: this.last.t, x, y }] : [];
  }

  /** Hand found again. Direct mode re-anchors to the hand; precise mode keeps the cursor where it is. */
  reacquire(mode: PointerMode) {
    this.last = null;
    this.onset = -1;
    this.speed = 0;
    this.closeRate = 0;
    if (mode === 'direct') { this.pos = null; this.trail = []; }
  }

  reset() {
    this.pos = null;
    this.last = null;
    this.onset = -1;
    this.onsetPos = null;
    this.off = { x: 0, y: 0 };
    this.trail = [];
    this.steady.reset();
    this.frozen = false;
  }
}

/**
 * Rest guard: a hand that is not presenting itself to the camera never acts. Typing, resting on the desk, reaching for
 * a mug, gesturing while talking: the palm turns edge-on or drops to the bottom of the picture.
 * Raised palms in our recordings face the camera at |nz| ≈ 0.9+; a hand on a keyboard seen from a laptop camera is
 * nearly edge-on (|nz| < 0.3).
 */
export const REST_NZ = 0.25;
export const REST_LOW_Y = 0.92;
/**
 * An edge-on palm only counts as resting in the lower part of the picture (typing, hand on the desk). Higher up it is
 * a hand pointing at the screen with the palm turned sideways: in 1.0.0 that froze the cursor and ate clicks.
 */
export const REST_EDGE_Y = 0.55;
const REST_IN_MS = 160, REST_OUT_MS = 220, ARM_MS = 250;

export class RestGuard {
  private since = -1;
  private wake = -1;
  resting = false;
  private armedAt = 0;

  /** `nz` = how squarely the palm faces the camera (0 edge-on .. 1 facing), `y` = palm centre in the image. */
  update(t: number, nz: number | undefined, y: number): boolean {
    const rest = (nz !== undefined && nz < REST_NZ && y > REST_EDGE_Y) || y > REST_LOW_Y;
    if (rest) {
      this.wake = -1;
      if (this.since < 0) this.since = t;
      if (!this.resting && t - this.since >= REST_IN_MS) this.resting = true;
    } else {
      this.since = -1;
      if (this.resting) {
        if (this.wake < 0) this.wake = t;
        if (t - this.wake >= REST_OUT_MS) { this.resting = false; this.armedAt = t + ARM_MS; }
      }
    }
    return this.resting;
  }

  /** A freshly raised hand moves the cursor at once but only acts (click, scroll, flick) after a short beat. */
  armed(t: number) { return !this.resting && t >= this.armedAt; }
  found(t: number) { this.armedAt = t + ARM_MS; this.since = -1; this.wake = -1; this.resting = false; }
  reset() { this.since = -1; this.wake = -1; this.resting = false; this.armedAt = 0; }
}

/**
 * Dwell click (accessibility): hold the cursor still for a moment and it clicks. Opt-in, because for most people it
 * fires when they only paused to read. After a dwell click the cursor must move away before the next one can start.
 */
export const DWELL_R = 0.012;
const DWELL_REARM = 0.03;

export class Dwell {
  private anchor: { x: number; y: number; t: number } | null = null;
  private fired: { x: number; y: number } | null = null;
  /** 0..1 progress of the current dwell, for the cursor ring. */
  progress = 0;

  /** Returns the point to click when a dwell completes. `blocked` = pinching, scrolling, dragging, resting. */
  update(t: number, x: number, y: number, ms: number, blocked: boolean, aspect: number): { x: number; y: number } | null {
    if (ms <= 0 || blocked) { this.anchor = null; this.progress = 0; return null; }
    const d = (p: { x: number; y: number }) => Math.hypot((x - p.x) * aspect, y - p.y);
    if (this.fired) {
      if (d(this.fired) < DWELL_REARM) { this.progress = 0; return null; }
      this.fired = null;
    }
    if (!this.anchor || d(this.anchor) > DWELL_R) { this.anchor = { x, y, t }; this.progress = 0; return null; }
    this.progress = Math.min(1, (t - this.anchor.t) / ms);
    if (this.progress < 1) return null;
    const at = { x: this.anchor.x, y: this.anchor.y };
    this.fired = at;
    this.anchor = null;
    this.progress = 0;
    return at;
  }

  /** Any click (a pinch too) counts as fired here: the cursor resting on the spot afterwards must not click again. */
  clicked(x: number, y: number) { this.fired = { x, y }; this.anchor = null; this.progress = 0; }

  reset() { this.anchor = null; this.fired = null; this.progress = 0; }
}

/** One-Euro filter (Casiez et al. 2012), for precise mode's own unclamped hand track. */
export class OneEuro {
  private x: number | undefined;
  private dx = 0;
  private t = 0;
  constructor(public minCutoff = 1, public beta = 0, public dCutoff = 1) {}
  filter(v: number, tMs: number): number {
    if (this.x === undefined) { this.x = v; this.t = tMs; return v; }
    const dt = Math.max(1e-3, (tMs - this.t) / 1000);
    this.t = tMs;
    const a = (fc: number) => 1 / (1 + 1 / (2 * Math.PI * fc) / dt);
    this.dx += a(this.dCutoff) * ((v - this.x) / dt - this.dx);
    this.x += a(this.minCutoff + this.beta * Math.abs(this.dx)) * (v - this.x);
    return this.x;
  }
  reset() { this.x = undefined; this.dx = 0; }
}
