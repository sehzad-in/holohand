import { OneEuro } from './one-euro';
import { bestFinger, classify, clamp, features, type HandFeatures } from './features';
import type { EngineOptions, EngineState, Finger, GestureEvent, HandInput, Pose } from './types';

export const defaultEngineOptions: EngineOptions = {
  mirror: true,
  pinchAt: 0.85,
  pinchRelease: 0.65,
  sensitivity: 0.5,
  fingers: { index: true, middle: true, pinky: true },
  debounceFrames: 2,
  dragThreshold: 0.04,
  swipeDistance: 1.0,
  swipeWindow: 450,
  swipeCooldown: 600,
  scrollGain: 2.2,
  smoothing: { minCutoff: 1.4, beta: 6 },
  zone: { adaptive: true, scale: 2.8, recenter: 0.15 },
  aspect: 4 / 3,
  palmScroll: true,
  swipe: true,
  twoHand: true,
};

const LOST_GRACE_MS = 260;
const TAP_MAX_MS = 1500;
const LOCK_MS = 170;
const LOCK_BREAK = 0.05;
const AFTER_FIST_MS = 450; // opening a fist sweeps fingers past the thumb: no pinch starts in that window
const PRESS_LOOKBACK_MS = 140;
const DRAG_MIN_MS = 250;
const SWIPE_MIN_SPEED = 3.2; // palm lengths per second
const FINGERS: Finger[] = ['index', 'middle', 'index', 'pinky']; // ring is too entangled with its neighbours to own a gesture
const OVERSCAN = 0.1; // reach the screen edges before the hand reaches the zone edges
const ZOOM_TRAVEL = 0.5; // zone heights of vertical travel to double (or halve) the zoom
const RETURN_MS = 1800; // the hand coming back after a flick is not a flick the other way
const OPPOSITE: Record<string, string> = { left: 'right', right: 'left', up: 'down', down: 'up' };
const SCROLL_MAX_SPEED = 1.6; // frame-heights per second; faster motion is treated as a swipe, not a scroll
const DEFAULT_CX = 0.5, DEFAULT_CY = 0.42;

interface Sample { t: number; x: number; y: number; open?: boolean }

/** A flat-ish hand: at least three straight fingers and the thumb away from the index. Where swipes start. */
const flat = (f: HandFeatures) => f.ext.filter((e) => e > 1.15).length >= 3 && f.pinchRatio > 0.6;

/**
 * Pure, deterministic gesture state machine. Feed it MediaPipe landmarks plus a timestamp,
 * get back gesture events with normalized (0..1) screen coordinates. No DOM access.
 */
export class GestureEngine {
  o: EngineOptions;
  state: EngineState = { hands: 0, x: 0.5, y: 0.5, pose: 'none', pinch: 0, fingers: [0, 0, 0, 0], finger: null, threshold: 0.85, pinching: false, zooming: false, dragging: false, scrolling: false, twoHand: false };
  screenAspect = 16 / 9;

  private fx = new OneEuro();
  private fy = new OneEuro();
  private present = false;
  private lastSeen = -1e9;
  private zone = { cx: DEFAULT_CX, cy: DEFAULT_CY, h: 0.55 };
  private palmEma = 0;
  private cand: Pose = 'none';
  private candN = 0;
  private pinchDown = false;
  private needRelease = false;
  private startT = 0;
  private sx = 0;
  private sy = 0;
  private lockUntil = 0;
  private lx = 0;
  private ly = 0;
  private hist: Sample[] = [];
  private trail: Sample[] = [];
  private pin: { x: number; y: number } | null = null;
  private lastSwipe: { t: number; dir: string } | null = null;
  private cooldownUntil = 0;
  private prevPalm: Sample | null = null;
  private two: { d0: number; a0: number } | null = null;
  private twoN = 0;
  private primaryLabel: string | undefined;
  private lastT = 0;
  private fi = 0; // finger index (0 index, 1 middle, 3 pinky) of the current pinch
  private zoom: { y: number; prev: number } | null = null;
  private flickArmed = 0;
  private prevClose = 0;
  private fistT = -1e9;
  private gone: { h: Sample[]; palm: number } | null = null; // the stroke a flat hand was making when tracking lost it

  constructor(opts: Partial<EngineOptions> = {}) {
    this.o = { ...defaultEngineOptions, ...opts, smoothing: { ...defaultEngineOptions.smoothing, ...opts.smoothing }, zone: { ...defaultEngineOptions.zone, ...opts.zone }, fingers: { ...defaultEngineOptions.fingers, ...opts.fingers } };
    this.applySmoothing();
  }

  setOptions(opts: Partial<EngineOptions>): void {
    this.o = { ...this.o, ...opts, smoothing: { ...this.o.smoothing, ...opts.smoothing }, zone: { ...this.o.zone, ...opts.zone }, fingers: { ...this.o.fingers, ...opts.fingers } };
    this.applySmoothing();
  }

  /** Sensitivity, centred on 0: -0.5 deliberate .. +0.5 hair-trigger. */
  private get k() { return clamp(this.o.sensitivity, 0, 1) - 0.5; }
  /** Effective closure needed to start (and to keep) a pinch. */
  private get enter() { return clamp(this.o.pinchAt - this.k * 0.3, 0.5, 1.1); }
  private get exit() { return Math.min(this.enter - 0.08, clamp(this.o.pinchRelease - this.k * 0.3, 0.3, 1)); }

  private applySmoothing() {
    for (const f of [this.fx, this.fy]) { f.minCutoff = this.o.smoothing.minCutoff; f.beta = this.o.smoothing.beta; }
  }

  reset(): void {
    this.present = false;
    this.pinchDown = false;
    this.needRelease = false;
    this.two = null;
    this.hist = [];
    this.prevPalm = null;
    this.trail = [];
    this.pin = null;
    this.cand = 'none';
    this.candN = 0;
    this.zoom = null;
    this.fx.reset();
    this.fy.reset();
    Object.assign(this.state, { hands: 0, pose: 'none', pinch: 0, fingers: [0, 0, 0, 0], finger: null, pinching: false, zooming: false, dragging: false, scrolling: false, twoHand: false });
  }

  /** Process one frame of detections. `t` is a monotonic timestamp in ms. */
  update(hands: HandInput[], t: number): GestureEvent[] {
    const out: GestureEvent[] = [];
    const s = this.state;
    const dt = Math.max(1, t - (this.lastT || t - 33));
    this.lastT = t;
    if (!hands.length) {
      // Fast flicks blur the hand and the tracker drops it mid-motion: judge the flick on what we saw.
      if (this.present && this.flickArmed && t - this.lastSeen < 200) this.trySwipe(out, this.hist[this.hist.length - 1], this.flickArmed, 0.6);
      this.flickArmed = 0;
      if (this.present && t - this.lastSeen > LOST_GRACE_MS) {
        this.gone = this.hist.some((p) => p.open) ? { h: this.hist.slice(), palm: this.palmEma } : null;
        this.endInteractions(out, false);
        if (this.two) this.endTwo(out);
        out.push({ type: 'handlost', x: s.x, y: s.y });
        this.reset();
      }
      return out;
    }
    this.lastSeen = t;
    const { aspect, mirror } = this.o;
    const feats = hands.map((h) => features(h.landmarks, aspect));
    // Keep the cursor on the same physical hand when two are visible.
    let pi = 0;
    if (hands.length > 1 && this.primaryLabel) {
      const idx = hands.findIndex((h) => h.handedness === this.primaryLabel);
      if (idx >= 0) pi = idx;
    }
    this.primaryLabel = hands[pi].handedness;
    const f = feats[pi];
    const mx = (x: number) => (mirror ? 1 - x : x);
    s.hands = hands.length;

    // --- Adaptive active zone: size follows hand scale (distance to camera), recentres on acquisition.
    this.palmEma = this.palmEma ? this.palmEma + (f.palm - this.palmEma) * (1 - Math.exp(-dt / 1500)) : f.palm;
    const z = this.zone;
    if (this.o.zone.adaptive) z.h = clamp(this.palmEma * this.o.zone.scale * (1 - this.k * 0.6), 0.22, 0.85);
    const zw = () => clamp((z.h * this.screenAspect) / aspect, 0.2, 0.95);
    const ax = mx(f.ax), ay = f.ay;
    let found = false;
    if (!this.present) {
      this.present = true;
      if (this.o.zone.adaptive) {
        const r = this.o.zone.recenter;
        z.cx = DEFAULT_CX + clamp(ax - DEFAULT_CX, -r, r);
        z.cy = DEFAULT_CY + clamp(ay - DEFAULT_CY, -r, r);
      }
      this.fx.reset();
      this.fy.reset();
      found = true;
    }
    if (this.o.zone.adaptive) {
      // Clutch: pushing past an edge drags the zone along, so the user never has to over-reach.
      const w = zw();
      const ex = Math.abs(ax - z.cx) - w / 2, ey = Math.abs(ay - z.cy) - z.h / 2;
      if (ex > 0) z.cx = clamp(z.cx + Math.sign(ax - z.cx) * ex, 0.15, 0.85);
      if (ey > 0) z.cy = clamp(z.cy + Math.sign(ay - z.cy) * ey, 0.15, 0.85);
    }
    const w = zw();
    const over = (v: number) => clamp((v - 0.5) * (1 + 2 * OVERSCAN) + 0.5, 0, 1);
    const rawX = over((ax - (z.cx - w / 2)) / w);
    const rawY = over((ay - (z.cy - z.h / 2)) / z.h);
    let x = this.fx.filter(rawX, t), y = this.fy.filter(rawY, t);
    if (found) {
      s.x = x;
      s.y = y;
      out.push({ type: 'handfound', x, y });
    }

    // --- Two-hand scale / rotate (both hands pinching).
    if (this.o.twoHand && hands.length >= 2) {
      const a = feats[0], b = feats[1];
      const thr = this.two ? this.exit : this.enter;
      const both = a.close[0] >= thr && b.close[0] >= thr;
      this.twoN = both === !!this.two ? 0 : this.twoN + 1;
      if (this.twoN >= this.o.debounceFrames) {
        this.twoN = 0;
        if (!this.two) {
          this.endInteractions(out, false);
          this.needRelease = true;
          const g = this.twoGeom(hands);
          this.two = { d0: g.d, a0: g.a };
          s.twoHand = true;
          out.push({ type: 'twohandstart', x: g.x, y: g.y, scale: 1, rotation: 0 });
        } else this.endTwo(out);
      }
      if (this.two) {
        const g = this.twoGeom(hands);
        let rot = g.a - this.two.a0;
        rot = Math.atan2(Math.sin(rot), Math.cos(rot));
        out.push({ type: 'twohand', x: g.x, y: g.y, scale: g.d / this.two.d0, rotation: rot });
      }
    } else if (this.two) this.endTwo(out);

    // --- Pose with hysteresis (pinch thresholds) + debounce.
    const fo = this.o.fingers;
    // A real right click keeps the index straight; a hand opening or closing (fist) curls it.
    const fin = this.pinchDown ? this.fi : bestFinger(f, [fo.index, fo.middle && f.ext[0] > 1.25, false, fo.pinky]);
    const thr = this.pinchDown ? this.exit : this.enter;
    const raw = classify(f, thr, fin);
    if (raw === this.cand) this.candN++;
    else { this.cand = raw; this.candN = 1; }
    const prev = s.pose;
    let pose = prev;
    // A clearly closed pinch doesn't wait for the debounce: at low frame rates every frame is 70 ms of lag.
    // Only when the fingers were already on their way (a one-frame tracking glitch still has to wait).
    // Releases only skip it when clearly open and not dragging: fast motion blurs the fingers for a frame, and a
    // dropped drag is far worse than one that ends a frame late.
    const firm = fin >= 0 && (raw === 'pinch' ? f.close[fin] >= thr + 0.12 && this.prevClose >= thr - 0.25 : this.pinchDown && !s.dragging && raw !== 'fist' && f.close[fin] < 0.3);
    this.prevClose = fin >= 0 ? f.close[fin] : 0;
    if (this.candN >= this.o.debounceFrames || prev === 'none' || firm) pose = this.cand;
    s.fingers = f.close.map((c) => Math.min(1, c));
    s.pinch = fin >= 0 ? Math.min(1, f.close[fin]) : 0;
    s.threshold = this.enter;
    if (!this.pinchDown && fin >= 0) this.fi = fin;

    // --- Palm scroll mode pins the cursor; the zone follows the hand so leaving the mode causes no jump.
    const scrollMode = this.o.palmScroll && pose === 'open' && !this.two && !this.pinchDown;
    if (scrollMode && !s.scrolling) {
      const back = this.trail.find((p) => p.t >= t - PRESS_LOOKBACK_MS) || { x: s.x, y: s.y };
      this.pin = { x: back.x, y: back.y };
    }
    s.scrolling = scrollMode;
    if (scrollMode && this.pin) {
      x = this.pin.x;
      y = this.pin.y;
      if (this.o.zone.adaptive) {
        z.cx = clamp(ax - (x - 0.5) * w, 0.2, 0.8);
        z.cy = clamp(ay - (y - 0.5) * z.h, 0.2, 0.8);
      }
    }

    // --- Click stabilisation: hold the cursor still around pinch transitions.
    if (t < this.lockUntil) {
      if (Math.hypot(x - this.lx, y - this.ly) > LOCK_BREAK) this.lockUntil = 0;
      else { x = this.lx; y = this.ly; }
    }

    if (raw === 'fist' || pose === 'fist') this.fistT = t;
    if (pose !== prev) {
      out.push({ type: 'pose', x, y, pose, prev });
      if (prev === 'fist') out.push({ type: 'fistend', x, y });
      if (pose === 'fist') out.push({ type: 'fist', x, y });
      if (pose === 'open') out.push({ type: 'openpalm', x, y });
      if (pose === 'point') out.push({ type: 'point', x, y });
      s.pose = pose;
    }

    // --- Pinch → click / drag.
    if (pose !== 'pinch') this.needRelease = false;
    if (!this.two) {
      if (pose === 'pinch' && !this.pinchDown && !this.needRelease && t - this.fistT > Math.max(AFTER_FIST_MS, 3 * dt)) {
        this.pinchDown = true;
        this.startT = t;
        // Retroactive press point: where the cursor was just before the fingers started closing.
        const back = this.trail.find((p) => p.t >= t - PRESS_LOOKBACK_MS) || { x: s.x, y: s.y };
        this.sx = this.lx = x = back.x;
        this.sy = this.ly = y = back.y;
        this.lockUntil = t + LOCK_MS;
        const finger = FINGERS[this.fi];
        s.finger = finger;
        out.push({ type: 'pinchstart', x, y, finger });
        if (finger === 'pinky') {
          this.zoom = { y: f.cy, prev: 0 };
          s.zooming = true;
          out.push({ type: 'zoomstart', x, y, scale: 1, delta: 0 });
        }
      } else if (this.pinchDown && this.zoom && pose === 'pinch') {
        // Pinky zoom: the cursor stays put, raising the hand zooms in, lowering it zooms out.
        x = this.sx; y = this.sy;
        const l = (this.zoom.y - f.cy) / (z.h * ZOOM_TRAVEL) * Math.LN2;
        const delta = l - this.zoom.prev;
        if (Math.abs(delta) > 0.002) {
          this.zoom.prev = l;
          out.push({ type: 'zoom', x, y, scale: Math.exp(l), delta });
        }
      } else if (this.pinchDown && pose !== 'pinch') {
        // Closing into a fist passes through a pinch-like shape: never let that become a click.
        this.endInteractions(out, pose !== 'fist');
        this.lx = x = s.x; this.ly = y = s.y;
        this.lockUntil = t + LOCK_MS * 0.7;
      } else if (this.pinchDown && this.fi === 0) {
        const moved = Math.hypot(x - this.sx, y - this.sy);
        const dragT = this.o.dragThreshold / (1 - this.k * 0.6); // same hand travel whatever the zone size
        if (!s.dragging && moved > dragT && (t - this.startT > DRAG_MIN_MS || moved > 2.5 * dragT)) {
          s.dragging = true;
          this.lockUntil = 0;
          out.push({ type: 'dragstart', x: this.sx, y: this.sy, dx: 0, dy: 0 });
        }
        if (s.dragging) out.push({ type: 'drag', x, y, dx: x - s.x, dy: y - s.y });
      }
    }
    s.pinching = this.pinchDown;

    // --- Palm scroll + swipe, driven by the palm centre.
    const pc: Sample = { t, x: mx(f.cx), y: f.cy, open: pose === 'open' };
    // A flick so fast the tracker lost the hand: it vanished on one side and reappeared on the other.
    const g = this.gone;
    this.gone = null;
    const gl = g && g.h[g.h.length - 1];
    if (found && g && gl && this.o.swipe && t - gl.t < 900 && flat(f) && t >= this.cooldownUntil) {
      // Assume the unseen part of the stroke took at most 300 ms.
      const back = { ...pc, t: Math.min(t, gl.t + 300) };
      this.hist = [...g.h, back];
      this.trySwipe(out, back, g.palm, 1, x, y);
      this.hist = [];
    }
    const prevPalm = this.prevPalm;
    this.prevPalm = pc;
    const fast = prevPalm ? Math.hypot((pc.x - prevPalm.x) * aspect, pc.y - prevPalm.y) / (dt / 1000) > SCROLL_MAX_SPEED : false;
    if (s.scrolling && prevPalm && !fast && t >= this.cooldownUntil) {
      const dx = (pc.x - prevPalm.x) / w, dy = (pc.y - prevPalm.y) / z.h;
      if (dx || dy) out.push({ type: 'scroll', x, y, dx: -dx * this.o.scrollGain, dy: -dy * this.o.scrollGain });
    }
    if (this.o.swipe && !this.pinchDown && !this.two && raw !== 'fist' && raw !== 'pinch') {
      pc.open = flat(f);
      this.hist.push(pc);
      while (this.hist.length && t - this.hist[0].t > this.o.swipeWindow) this.hist.shift();
      this.flickArmed = this.palmEma;
      // Swipes start from a flat hand, so fast cursor moves with a pointing or curled hand never swipe.
      this.trySwipe(out, pc, f.palm, 1, x, y);
    } else { this.hist = []; this.flickArmed = 0; }

    s.x = x;
    s.y = y;
    this.trail.push({ t, x, y });
    while (this.trail.length && t - this.trail[0].t > 400) this.trail.shift();
    out.push({ type: 'move', x, y, pose, pinch: s.pinch });
    return out;
  }

  /** Look back through the palm history for a fast, mostly straight stroke. `scale` < 1 relaxes the distance. */
  private trySwipe(out: GestureEvent[], pc: Sample | undefined, palm: number, scale = 1, x = this.state.x, y = this.state.y) {
    const t = pc?.t ?? 0;
    if (!pc || t < this.cooldownUntil || this.hist.length < 2) return;
    const aspect = this.o.aspect;
    const ease = 1 - this.k * 0.8; // sensitivity: shorter, slower flicks count
    const need = Math.max(0.08, this.o.swipeDistance * palm * ease) * scale;
    for (const o0 of this.hist) {
      if (!o0.open) continue;
      const dx = (pc.x - o0.x) * aspect, dy = pc.y - o0.y;
      const adx = Math.abs(dx), ady = Math.abs(dy), d = Math.max(adx, ady);
      const speed = d / Math.max(0.03, (t - o0.t) / 1000);
      if (d > need && speed > SWIPE_MIN_SPEED * palm * ease && d > 1.6 * Math.min(adx, ady)) {
        const direction = adx > ady ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
        // Ignore the hand's return stroke right after a swipe.
        const ret = this.lastSwipe && t - this.lastSwipe.t < RETURN_MS && OPPOSITE[direction] === this.lastSwipe.dir;
        if (!ret) {
          out.push({ type: 'swipe', x, y, direction, velocity: speed });
          this.lastSwipe = { t, dir: direction };
        }
        this.cooldownUntil = t + this.o.swipeCooldown;
        this.hist = [];
        this.flickArmed = 0;
        return;
      }
    }
  }

  private twoGeom(hands: HandInput[]) {
    const { aspect, mirror } = this.o;
    const p = (h: HandInput) => {
      const l = h.landmarks;
      const x = (l[4].x + l[8].x) / 2;
      return { x: mirror ? 1 - x : x, y: (l[4].y + l[8].y) / 2 };
    };
    const pa = p(hands[0]), pb = p(hands[1]);
    // Sort left→right so rotation is stable regardless of detection order.
    const [l, r] = pa.x <= pb.x ? [pa, pb] : [pb, pa];
    const dx = (r.x - l.x) * aspect, dy = r.y - l.y;
    const w = clamp((this.zone.h * this.screenAspect) / aspect, 0.2, 0.95);
    const cx = (l.x + r.x) / 2, cy = (l.y + r.y) / 2;
    return {
      d: Math.max(1e-3, Math.hypot(dx, dy)),
      a: Math.atan2(dy, dx),
      x: clamp((cx - (this.zone.cx - w / 2)) / w, 0, 1),
      y: clamp((cy - (this.zone.cy - this.zone.h / 2)) / this.zone.h, 0, 1),
    };
  }

  private endTwo(out: GestureEvent[]) {
    out.push({ type: 'twohandend', x: this.state.x, y: this.state.y, scale: 1, rotation: 0 });
    this.two = null;
    this.state.twoHand = false;
  }

  private endInteractions(out: GestureEvent[], allowTap: boolean) {
    const s = this.state;
    if (!this.pinchDown) return;
    this.pinchDown = false;
    s.pinching = false;
    const finger = FINGERS[this.fi];
    s.finger = null;
    out.push({ type: 'pinchend', x: s.x, y: s.y, finger });
    if (this.zoom) {
      out.push({ type: 'zoomend', x: this.sx, y: this.sy, scale: Math.exp(this.zoom.prev), delta: 0 });
      this.zoom = null;
      s.zooming = false;
    } else if (finger === 'middle') {
      if (allowTap && this.lastT - this.startT < TAP_MAX_MS) out.push({ type: 'rightclick', x: this.sx, y: this.sy });
    } else if (s.dragging) {
      s.dragging = false;
      out.push({ type: 'dragend', x: s.x, y: s.y, dx: 0, dy: 0 });
    } else if (allowTap && this.lastT - this.startT < TAP_MAX_MS) {
      out.push({ type: 'pinch', x: this.sx, y: this.sy });
    }
  }
}
