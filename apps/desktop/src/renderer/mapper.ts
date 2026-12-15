/**
 * Desktop mapper: turns HoloHand GestureEngine events into OS input actions.
 * Pure and DOM-free so it is unit-tested with recorded event streams.
 *
 *   index + thumb pinch, tap     → left click (double-tap = double-click)
 *   index + thumb pinch, move    → left drag
 *   middle + thumb pinch, tap    → right click
 *   pinky + thumb pinch, move    → zoom (Ctrl + wheel): up = in, down = out
 *   fist, move any direction     → scroll: the page follows the fist, speed follows the fist, flings on release
 *   flick with a flat hand       → a shortcut per direction (arrows, back/forward, tabs, desktops, media, custom)
 *   move or tilt the palm        → moves the cursor (tilt aims it like a flashlight)
 *   relaxed or open hand         → only moves the cursor, never clicks or scrolls
 */
import type { InputAction, Settings } from '../shared/types';
import { flickCombo } from '../shared/shortcuts';
import { FistScroll, Flick, PalmAim, type HandSample } from './hand-gestures';
import { Dwell, OneEuro, Pointer, RestGuard, type PointerTuning } from './pointer';

// The engine's event union is widened here so this file works with both the current and the finger-aware engine.
export interface EngineEvent {
  type: string;
  x: number;
  y: number;
  finger?: 'index' | 'middle' | 'pinky' | string;
  direction?: 'left' | 'right' | 'up' | 'down';
  dx?: number;
  dy?: number;
  scale?: number;
  delta?: number;
}

export interface MapperOut {
  actions: InputAction[];
  /** Human-readable gesture name for the HUD and sounds ('click', 'right-click', ...). */
  cues: string[];
}

/** Ctrl+wheel notches per unit of natural-log zoom (~12 % per notch). */
const ZOOM_NOTCH = 0.12;
const EDGE = 0.06;
/** Extra reach around the screen centre per sensitivity step, on top of the edge margin. */
const REACH_PER_STEP = 0.035;
/** Palm tilt → screen fraction (unit-normal change of ~0.5 ≈ 30° tilt ≈ 40 % of the screen). */
const AIM_GAIN = 0.8;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Screen fraction a pinched hand must travel before a drag presses the button, or hold time. */
// Scaled with the smaller hand box (2.1 vs the library's 2.8 palm lengths), so the same hand wobble is tolerated.
const DRAG_COMMIT = 0.055;
const DRAG_HOLD_MS = 900;
const FIST_GUARD_MS = 450;
/** See closingHand(). */
const STALE_PINCH_MS = 350;
const CLOSING_WINDOW_MS = 1000;

export class DesktopMapper {
  private dragging = false;
  /** Engine said "drag" but the hand has barely moved yet: hold off pressing so a shaky pinch is still a click. */
  private pending: { x: number; y: number; t: number; at: { x: number; y: number }; last?: { x: number; y: number } } | null = null;
  private lastMove = { x: -1, y: -1 };
  private zoomAcc = 0;
  readonly fist = new FistScroll();
  private flick = new Flick();
  private fistDebounce = 0;
  /** Opening or closing a fist sweeps the fingertips past the thumb: pinches that start near a fist are ignored. */
  private lastFistT = -Infinity;
  private pinchStartT = -1e9;
  /** Where the current pinch should click: where the cursor was before the fingers began to close. */
  private press: { x: number; y: number } | null = null;
  private lastClick: { t: number; x: number; y: number } | null = null;
  /** A left click held back a moment because the hand may be closing into a fist (see suspectClosing()). */
  private heldTap: { x: number; y: number; until: number } | null = null;
  private aim = new PalmAim();
  readonly pointer = new Pointer();
  readonly rest = new RestGuard();
  readonly dwell = new Dwell();
  /** Precise mode tracks the palm itself, unclamped: the engine's zone pins at its edges, which would stall the cursor. */
  private hx = new OneEuro();
  private hy = new OneEuro();
  private sizeEma = 0;
  private lastT = 0;
  private mode: string | null = null;
  /** Screen width / height, so the steadiness circle is round. */
  screenAspect = 16 / 9;
  private get nearFist() { return this.pinchStartT - this.lastFistT < this.fistGuard; }
  /**
   * Fist guard in ms, stretched on slow cameras: at 5 fps three frames already take 600 ms, so a fixed 450 ms guard
   * could expire between two frames of one fist opening, and the fingertips sweeping past the thumb then read as a tap.
   */
  /**
   * A whole hand closing into a fist passes through a pinch, and the engine can report it late, after the fingers
   * have already been shut for a while (it waits out its own fist candidates). A deliberate pinch is reported as the
   * fingers meet. So a pinch that arrives with every finger curled, fingers already shut for a few frames, and an open
   * hand (3+ straight fingers) less than a second ago is a fist on its way, never a press. A pinch whose fingers have
   * been shut far longer than any debounce is stale and never a press either.
   */
  private closingHand(now: number, curled: boolean): boolean {
    if (this.closedT < 0) return false;
    const shutFor = now - this.closedT;
    if (shutFor > Math.max(STALE_PINCH_MS, this.frameDt * 3.5)) return true;
    return curled && shutFor > Math.max(150, this.frameDt * 1.5) && this.straightLog.some((e) => e.n >= 3);
  }
  /** Curled shut now, and open (3+ straight fingers) less than a second ago: maybe a tap, maybe a fist on its way. */
  private suspectClosing(curled: boolean): boolean {
    return curled && this.straightLog.some((e) => e.n >= 3);
  }
  private get fistGuard() { return Math.max(FIST_GUARD_MS, this.frameDt * 3); }
  private frameDt = 33;
  private lastFrameT = -1;
  /** The current pinch touched a fist (began near one, or a fist or curled hand appeared while it was held). */
  private pinchTainted = false;
  private closedT = -1;
  private straightLog: { t: number; n: number }[] = [];

  constructor(public s: Settings) {}

  /** Engine 0..1 → screen 0..1 with an edge margin so corners are reachable without leaving the camera. */
  static edge(v: number, reach = 1): number {
    const r = 0.5 + ((v - 0.5) * reach) / (1 - 2 * EDGE);
    return r < 0 ? 0 : r > 1 ? 1 : r;
  }

  /** Higher sensitivity = less hand travel: 1 → 0.83x … 6 → 1x … 10 → 1.14x on top of the engine's own zone scaling. */
  private get reach() { return 1 + (this.s.sensitivity - 6) * REACH_PER_STEP; }
  private toScreen(v: number) { return DesktopMapper.edge(v, this.reach); }

  /** Dead-zone radius (screen height fraction) from the steadiness setting: 1 → 0.18 %, 5 → 0.5 %, 10 → 0.9 %. */
  private get steadyR() { return 0.001 + this.s.smoothing * 0.0008; }

  /** Wheel units per palm length of fist travel (slow speed), from the scroll-speed setting. */
  private get scrollBase() { return 240 + this.s.scrollSpeed * 72; } // 1 → 312, 5 → 600, 10 → 960

  private get tuning(): PointerTuning {
    return { mode: this.s.pointer || 'precise', gain: Math.pow(1.09, this.s.sensitivity - 6), steadyR: this.steadyR, aspect: this.screenAspect };
  }

  /** The cursor as it stands (screen 0..1). */
  get cursor() { return this.pointer.out; }

  /**
   * One camera frame. `hand` is the primary hand's palm (null when no hand), `fist` the engine's debounced fist pose,
   * `closure` the strongest pinch closure and `thr` the closure where a pinch fires.
   */
  map(events: EngineEvent[], now: number, hand: HandSample | null = null, fistPose = false, closure = 0, thr = 0.85): MapperOut {
    const actions: InputAction[] = [], cues: string[] = [];
    const g = this.s.gestures;

    // --- Rest guard: a hand that isn't presenting itself to the camera only ever moves the cursor (or nothing).
    if (events.some((e) => e.type === 'handfound')) this.rest.found(now);
    const resting = this.s.restGuard !== false && !!hand && this.rest.update(now, hand.nz, hand.y);
    const armed = this.s.restGuard === false || this.rest.armed(now);

    if (this.lastFrameT >= 0) { const dt = Math.min(500, Math.max(5, now - this.lastFrameT)); this.frameDt += (dt - this.frameDt) * 0.2; }
    this.lastFrameT = now;
    if (fistPose) this.lastFistT = now;
    // --- Fist scroll (before cursor moves, so a starting fist parks the cursor this very frame).
    const wasFist = this.fist.active;
    // Require two frames of fist so closing into a pinch never scrolls.
    // Once scrolling, a curled hand (no straight finger) keeps the grab even if the engine's pose flickers for a frame.
    const curled = !!hand && hand.straight === 0;
    // Closing-hand memory: when the fingers last shut, and how straight the hand was over the last second.
    if (closure >= thr) { if (this.closedT < 0) this.closedT = now; } else this.closedT = -1;
    if (hand) this.straightLog.push({ t: now, n: hand.straight });
    while (this.straightLog.length && now - this.straightLog[0].t > CLOSING_WINDOW_MS) this.straightLog.shift();
    if (curled && this.fist.active) this.lastFistT = now;
    if (this.fist.active) this.lastFistT = now;
    if (this.pinchHeld && (fistPose || this.fist.active)) this.pinchTainted = true;
    // A pinch that turned into a fist was the hand closing, not a press: it never becomes a click or a drag.
    if (this.pinchTainted && this.pending) this.pending = null;
    const holding = g.scroll && !this.dragging && !this.pending && (this.fist.active ? fistPose || curled : fistPose && armed);
    this.fistDebounce = holding ? this.fistDebounce + 1 : 0;
    const w = this.fist.update(hand, this.fistDebounce >= 2 || (this.fist.active && holding), { base: this.scrollBase, natural: this.s.naturalScroll });
    if (w.dx || w.dy) actions.push({ t: 'scroll', dx: w.dx, dy: w.dy });
    if (!wasFist && this.fist.active) cues.push('grab');
    if (wasFist && !this.fist.active) cues.push('release');

    // --- Palm aim: frozen while the hand is busy (closing a pinch, dragging, scrolling) so clicks land where aimed.
    const busy = this.fist.active || fistPose || curled || this.dragging || !!this.pending || closure > 0.45 || resting;
    const off = this.s.palmAim ? this.aim.update(hand, busy, AIM_GAIN) : (this.aim.reset(), this.aim.offset);

    // --- Flick, from palm velocity (flat hand, not while pinching, dragging or scrolling).
    if (g.swipe) {
      const blocked = !armed || this.fist.active || fistPose || this.dragging || !!this.pending || events.some((e) => e.type === 'pinchstart');
      const dir = this.flick.update(hand, blocked, true, { sensitivity: (this.s.sensitivity - 1) / 9 });
      if (dir) {
        const combo = flickCombo(this.s.flicks, this.s.flickCustom, dir);
        if (combo) { actions.push({ t: 'keys', combo }); cues.push('swipe-' + dir); }
      }
    }

    // --- Cursor: one pointer update per frame, from the last position the engine reported.
    let ev: EngineEvent | undefined;
    for (const e of events) if (e.type === 'move' || e.type === 'drag' || e.type === 'handfound') ev = e;
    const tune = this.tuning;
    if (events.some((e) => e.type === 'handfound') || tune.mode !== this.mode) {
      this.pointer.reacquire(tune.mode);
      this.hx.reset(); this.hy.reset(); this.sizeEma = 0;
      this.mode = tune.mode;
    }
    if (ev) {
      const hold = this.fist.active || !!this.pending || resting || (this.pinchHeld && !this.dragging);
      let tx = clamp01(this.toScreen(ev.x) + off.x), ty = clamp01(this.toScreen(ev.y) + off.y);
      if (tune.mode === 'precise' && hand) ({ x: tx, y: ty } = this.handTrack(hand, now, off));
      const p = this.pointer.update({ t: now, x: tx, y: ty, closure, thr, hold, dragging: this.dragging }, tune);
      this.emitMove(actions, p.x, p.y);
    }

    const clickAt = (b: 'left' | 'right', at: { x: number; y: number }) => {
      let { x, y } = at;
      // A second tap close in time and space is a double-click: land it exactly on the first, or Windows won't pair them.
      const lc = this.lastClick;
      if (b === 'left' && lc && now - lc.t < 550 && Math.hypot((x - lc.x) * this.screenAspect, y - lc.y) < 0.03) ({ x, y } = lc);
      this.emitMove(actions, x, y, true);
      this.pointer.jump(x, y);
      actions.push({ t: 'click', b });
      this.dwell.clicked(x, y);
      if (b === 'left') this.lastClick = { t: now, x, y };
    };
    const pressAt = () => this.press || this.pointer.pressPoint(now);

    // --- Dwell click (opt-in): the cursor held still clicks where it rests.
    if (ev && this.s.dwellMs > 0 && g.leftClick) {
      const blocked = !armed || resting || this.fist.active || fistPose || this.dragging || !!this.pending || this.pinchHeld || closure > 0.5;
      const at = this.dwell.update(now, this.pointer.out.x, this.pointer.out.y, this.s.dwellMs, blocked, this.screenAspect);
      if (at) { clickAt('left', at); cues.push('click'); }
    } else this.dwell.reset();

    // A held-back tap clicks a moment later unless the hand turned out to be closing into a fist.
    if (this.heldTap) {
      const h = this.heldTap;
      if (!hand || fistPose || this.fist.active || closure >= thr || events.some((e) => e.type === 'pinchstart')) this.heldTap = null;
      else if (now >= h.until) { this.heldTap = null; clickAt('left', h); cues.push('click'); }
    }
    const tapOrHold = (at: { x: number; y: number }) => {
      if (this.suspectClosing(curled)) this.heldTap = { x: at.x, y: at.y, until: now + Math.max(120, this.frameDt * 2.5) };
      else { clickAt('left', at); cues.push('click'); }
    };

    let endPress = false;
    for (const e of events) {
      const finger = e.finger || 'index';
      switch (e.type) {
        case 'move':
        case 'drag':
          if (this.pending) {
            const p = this.pending;
            p.last = { x: e.x, y: e.y };
            // Wait out the fist guard first: a hand closing into a fist sweeps the index tip past the thumb and across
            // the frame before the fist itself is recognised, and that must never press the mouse button.
            const settled = now - this.pinchStartT > this.fistGuard && !this.pinchTainted && !fistPose && !this.fist.active;
            if (settled && (Math.hypot(e.x - p.x, e.y - p.y) > DRAG_COMMIT || now - p.t > DRAG_HOLD_MS)) {
              this.pending = null;
              this.emitMove(actions, p.at.x, p.at.y, true);
              this.pointer.jump(p.at.x, p.at.y);
              actions.push({ t: 'down', b: 'left' });
              this.dragging = true;
              cues.push('drag');
            }
          }
          break;
        case 'handfound':
          this.fist.stop();
          cues.push('found');
          break;
        case 'handlost':
          this.pending = null;
          this.press = null;
          this.pinchHeld = false;
          this.endDrag(actions);
          this.fist.stop();
          this.flick.reset();
          this.aim.reset();
          this.rest.reset();
          this.dwell.reset();
          this.closedT = -1;
          this.straightLog = [];
          this.heldTap = null;
          cues.push('lost');
          break;
        case 'pinchstart':
          this.pinchStartT = now;
          this.pinchHeld = true;
          this.press = this.pointer.pressPoint(now);
          if (curled && finger !== 'index') this.lastFistT = now;
          this.pinchTainted = this.nearFist || fistPose || this.fist.active || this.closingHand(now, curled);
          if (this.nearFist || !armed) break;
          if (finger === 'pinky' && !g.zoom) break;
          cues.push(finger === 'index' ? 'press' : finger === 'middle' ? 'press-right' : 'press-zoom');
          break;
        case 'pinch':
          // A tap (pinch + release without moving). Click where the pinch began.
          if (finger === 'index' && g.leftClick && armed && !this.nearFist && now - this.lastFistT > this.fistGuard && !this.pinchTainted) {
            tapOrHold(pressAt());
          }
          break;
        case 'rightclick':
          // A real right click keeps the index up; a hand with every finger curled is a fist on its way open or shut.
          if (g.rightClick && armed && !this.nearFist && now - this.lastFistT > this.fistGuard && !this.pinchTainted && !curled && !this.fist.active) {
            clickAt('right', pressAt());
            cues.push('right-click');
          }
          break;
        case 'dragstart':
          if (finger === 'index' && armed && !this.dragging && !this.pending && !this.nearFist) {
            const at = pressAt();
            if (g.drag) this.pending = { x: e.x, y: e.y, t: now, at };
            else if (g.leftClick) this.pending = { x: e.x, y: e.y, t: Infinity, at };
          }
          break;
        case 'dragend':
        case 'pinchend':
          if (this.pending && (finger === 'index' || e.type === 'dragend')) {
            // Released before really moving: that was a click.
            const p = this.pending;
            this.pending = null;
            // Closing into a fist passes through a pinch: that release is never a click.
            const clean = !fistPose && now - this.lastFistT > this.fistGuard && !this.pinchTainted;
            const moved = p.last && Math.hypot(p.last.x - p.x, p.last.y - p.y) > DRAG_COMMIT;
            if (moved && g.drag && clean && !curled) {
              // A quick pinch-and-move, released before a drag could safely begin: do the whole drag now.
              const k = this.reach / (1 - 2 * EDGE);
              this.emitMove(actions, p.at.x, p.at.y, true);
              this.pointer.jump(p.at.x, p.at.y);
              actions.push({ t: 'down', b: 'left' });
              const to = { x: clamp01(p.at.x + (p.last!.x - p.x) * k), y: clamp01(p.at.y + (p.last!.y - p.y) * k) };
              this.emitMove(actions, to.x, to.y, true);
              this.pointer.jump(to.x, to.y);
              actions.push({ t: 'up', b: 'left' });
              cues.push('drag');
            } else if (g.leftClick && clean) {
              tapOrHold(p.at);
            }
          }
          if (finger === 'index' || e.type === 'dragend') this.endDrag(actions);
          // Keep the press point until the frame ends: the engine reports the tap ('pinch') right after 'pinchend'.
          if (e.type === 'pinchend') { this.pinchHeld = false; endPress = true; }
          break;
        case 'zoomstart':
          this.zoomAcc = 0;
          if (g.zoom && armed) cues.push('zoom');
          break;
        case 'zoom':
          if (g.zoom && armed && !this.nearFist && !this.fist.active && !curled) this.zoomBy(e.delta || 0, actions);
          break;
      }
    }
    if (endPress) this.press = null;
    return { actions, cues };
  }

  private pinchHeld = false;

  /**
   * Palm position in "screen fractions", unclamped, smoothed like the engine's cursor. Same scale as direct mode
   * (the hand zone is ~2.1 palm lengths tall), so one hand movement feels alike in both modes.
   */
  private handTrack(h: HandSample, now: number, off: { x: number; y: number }) {
    const dt = this.lastT ? Math.min(200, Math.max(1, now - this.lastT)) : 33;
    this.lastT = now;
    this.sizeEma = this.sizeEma ? this.sizeEma + (h.size - this.sizeEma) * (1 - Math.exp(-dt / 1500)) : h.size;
    const k = (this.s.sensitivity - 1) / 9 - 0.5;
    const zone = 2.1 * (1 - k * 0.6) * (1 - 2 * EDGE) / this.reach; // palm lengths per screen height
    const ux = (-(h.x * h.aspect) / this.sizeEma) / (zone * this.screenAspect), uy = h.y / this.sizeEma / zone;
    const sm = { minCutoff: 0.9 * Math.pow(0.8, this.s.smoothing - 5), beta: 4 };
    for (const f of [this.hx, this.hy]) { f.minCutoff = sm.minCutoff; f.beta = sm.beta; }
    return { x: this.hx.filter(ux, now) + off.x, y: this.hy.filter(uy, now) + off.y };
  }

  private emitMove(actions: InputAction[], x: number, y: number, force = false) {
    if (force || Math.abs(x - this.lastMove.x) > 1e-4 || Math.abs(y - this.lastMove.y) > 1e-4) {
      actions.push({ t: 'move', x, y });
      this.lastMove = { x, y };
    }
  }

  private zoomBy(delta: number, actions: InputAction[]) {
    this.zoomAcc += delta;
    const steps = Math.trunc(this.zoomAcc / ZOOM_NOTCH);
    if (steps) {
      this.zoomAcc -= steps * ZOOM_NOTCH;
      actions.push({ t: 'zoom', steps });
    }
  }

  private endDrag(actions: InputAction[]) {
    if (!this.dragging) return;
    this.dragging = false;
    actions.push({ t: 'up', b: 'left' });
  }

  /** Call every animation frame: emits fling momentum after a fist scroll. */
  tick(now: number): InputAction[] {
    const u = this.fist.glide(now);
    return u.dx || u.dy ? [{ t: 'scroll', dx: u.dx, dy: u.dy }] : [];
  }

  /** The real cursor is somewhere else (the user moved the mouse): continue from there in precise mode. */
  syncCursor(x: number, y: number) {
    if ((this.s.pointer || 'precise') === 'precise') { this.pointer.jump(x, y); this.lastMove = { x, y }; }
  }

  /** Stop everything (pause, hand lost, settings change). */
  reset(): InputAction[] {
    const a: InputAction[] = [];
    this.pending = null;
    this.press = null;
    this.pinchHeld = false;
    this.endDrag(a);
    this.fist.stop();
    this.flick.reset();
    this.aim.reset();
    this.rest.reset();
    this.dwell.reset();
    this.pointer.reacquire(this.tuning.mode);
    this.zoomAcc = 0;
    return a;
  }

  get isDragging() { return this.dragging; }
}

/** Settings → GestureEngine options. Works with both the current engine and the finger-aware one. */
export function engineOptions(s: Settings, supported: Record<string, unknown>): Record<string, unknown> {
  const o: Record<string, unknown> = {
    // Calmer than the web lib: a desktop cursor should glide, not twitch. Steadiness 5 ≈ minCutoff 0.9.
    smoothing: { minCutoff: 0.9 * Math.pow(0.8, s.smoothing - 5), beta: 4 },
    // Scroll (fist) and flick are detected by the desktop app itself; two-hand zoom is replaced by pinky zoom.
    swipe: false,
    palmScroll: false,
    twoHand: false,
    // Smaller hand box than the web library (2.8 palm lengths tall): a short, comfortable move crosses the screen.
    zone: { adaptive: true, scale: 2.1, recenter: 0.15 },
  };
  if ('sensitivity' in supported) o.sensitivity = (s.sensitivity - 1) / 9;
  else o.zone = { adaptive: true, scale: 5 * Math.pow(0.84, s.sensitivity - 1), recenter: 0.12 };
  if ('pinchAt' in supported) {
    // The desktop has its own click-threshold slider, so sensitivity only drives reach + flicks there:
    // cancel the engine's sensitivity shift on the pinch threshold.
    const k = (s.sensitivity - 1) / 9 - 0.5;
    o.pinchAt = s.pinchAt / 100 + k * 0.3;
    o.pinchRelease = Math.max(0.4, s.pinchAt / 100 - 0.2);
    // The pinky is always tracked, even with zoom off: a pinky pinch must be known as one, or the engine would
    // credit it to the index finger and click.
    o.fingers = { index: s.gestures.leftClick || s.gestures.drag, middle: s.gestures.rightClick, pinky: true };
  } else {
    // Old engine: closure = (1.1 - ratio) / (1.1 - pinchEnter). Fire when the fingers are pinchAt % closed.
    const enter = 1.1 - (s.pinchAt / 100) * 0.75;
    o.pinchEnter = enter;
    o.pinchExit = enter + 0.15;
  }
  return o;
}

/** Closure of the fingers that can click (index, middle, pinky), as far as their gestures are on. */
export function pinchClosure(f: number[], g: Settings['gestures']): number {
  return Math.max(g.leftClick || g.drag ? f[0] || 0 : 0, g.rightClick ? f[1] || 0 : 0, g.zoom ? f[3] || 0 : 0);
}
