/**
 * Desktop mapper: turns HoloHand GestureEngine events into OS input actions.
 * Pure and DOM-free so it is unit-tested with recorded event streams.
 *
 *   index + thumb pinch, tap     → left click (double-tap = double-click)
 *   index + thumb pinch, move    → left drag
 *   middle + thumb pinch, tap    → right click
 *   pinky + thumb pinch, move    → zoom (Ctrl + wheel): up = in, down = out
 *   fist, move up / down         → scroll: the page follows the fist, speed follows the fist, flings on release
 *   flick with a flat hand       → swipe action (arrows, back/forward, desktops, media)
 *   relaxed or open hand         → only moves the cursor, never clicks or scrolls
 */
import type { InputAction, Settings, SwipeAction } from '../shared/types';
import { FistScroll, Flick, type HandSample } from './hand-gestures';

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

const SWIPES: Record<Exclude<SwipeAction, 'off'>, Record<string, string[]>> = {
  arrows: { left: ['left'], right: ['right'], up: ['up'], down: ['down'] },
  // Like a touchpad: hand moves right = go back.
  history: { right: ['browserback'], left: ['browserforward'], up: ['pageup'], down: ['pagedown'] },
  desktops: { left: ['ctrl', 'win', 'right'], right: ['ctrl', 'win', 'left'], up: ['win', 'tab'], down: ['win', 'd'] },
  media: { right: ['medianext'], left: ['mediaprev'], up: ['volumeup'], down: ['mediaplay'] },
};

/** Ctrl+wheel notches per unit of natural-log zoom (~12 % per notch). */
const ZOOM_NOTCH = 0.12;
const EDGE = 0.06;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Screen fraction a pinched hand must travel before a drag presses the button, or hold time. */
const DRAG_COMMIT = 0.04;
const DRAG_HOLD_MS = 900;
const FIST_GUARD_MS = 450;

export class DesktopMapper {
  private dragging = false;
  /** Engine said "drag" but the hand has barely moved yet: hold off pressing so a shaky pinch is still a click. */
  private pending: { x: number; y: number; t: number } | null = null;
  private lastMove = { x: -1, y: -1 };
  private zoomAcc = 0;
  readonly fist = new FistScroll();
  private flick = new Flick();
  private fistDebounce = 0;
  /** After a fist scroll the cursor eases from where it was parked back to the hand, instead of jumping. */
  private glide: { ox: number; oy: number; t: number } | null = null;
  private engineXY = { x: 0.5, y: 0.5 };
  /** Opening or closing a fist sweeps the fingertips past the thumb: pinches that start near a fist are ignored. */
  private lastFistT = -Infinity;
  private pinchStartT = -1e9;
  private get nearFist() { return this.pinchStartT - this.lastFistT < FIST_GUARD_MS; }

  constructor(public s: Settings) {}

  /** Engine 0..1 → screen 0..1 with an edge margin so corners are reachable without leaving the camera. */
  static edge(v: number): number {
    const r = (v - EDGE) / (1 - 2 * EDGE);
    return r < 0 ? 0 : r > 1 ? 1 : r;
  }

  /** Wheel units per palm length of fist travel (slow speed), from the scroll-speed setting. */
  private get scrollBase() { return 240 + this.s.scrollSpeed * 72; } // 1 → 312, 5 → 600, 10 → 960

  /**
   * One camera frame. `hand` is the primary hand's palm (null when no hand), `fist` the engine's debounced fist pose.
   */
  map(events: EngineEvent[], now: number, hand: HandSample | null = null, fistPose = false): MapperOut {
    const actions: InputAction[] = [], cues: string[] = [];
    const g = this.s.gestures;

    if (fistPose) this.lastFistT = now;
    // --- Fist scroll (before cursor moves, so a starting fist parks the cursor this very frame).
    const wasFist = this.fist.active;
    // Require two frames of fist so closing into a pinch never scrolls.
    // Once scrolling, a curled hand (no straight finger) keeps the grab even if the engine's pose flickers for a frame.
    const curled = !!hand && hand.straight === 0;
    if (curled && this.fist.active) this.lastFistT = now;
    const holding = g.scroll && !this.dragging && !this.pending && (fistPose || (this.fist.active && curled));
    this.fistDebounce = holding ? this.fistDebounce + 1 : 0;
    const units = this.fist.update(hand, this.fistDebounce >= 2 || (this.fist.active && holding), { base: this.scrollBase, natural: this.s.naturalScroll });
    if (units) actions.push({ t: 'scroll', dx: 0, dy: units });
    if (!wasFist && this.fist.active) cues.push('grab');
    if (wasFist && !this.fist.active) {
      cues.push('release');
      this.glide = { ox: this.lastMove.x - DesktopMapper.edge(this.engineXY.x), oy: this.lastMove.y - DesktopMapper.edge(this.engineXY.y), t: now };
    }

    // --- Flick, from palm velocity (flat hand, not while pinching, dragging or scrolling).
    if (g.swipe && this.s.swipeAction !== 'off') {
      const blocked = this.fist.active || fistPose || this.dragging || !!this.pending || events.some((e) => e.type === 'pinchstart');
      const dir = this.flick.update(hand, blocked, true, { sensitivity: (this.s.sensitivity - 1) / 9 });
      if (dir) {
        const combo = SWIPES[this.s.swipeAction][dir];
        if (combo) { actions.push({ t: 'keys', combo }); cues.push('swipe-' + dir); }
      }
    }

    const move = (x: number, y: number, force = false) => {
      this.engineXY = { x, y };
      if (this.fist.active && !force) return; // cursor stays parked while scrolling, so the wheel goes to that window
      let sx = DesktopMapper.edge(x), sy = DesktopMapper.edge(y);
      if (this.glide) {
        const k = Math.exp(-(now - this.glide.t) / 220);
        if (k < 0.02) this.glide = null;
        else { sx = clamp01(sx + this.glide.ox * k); sy = clamp01(sy + this.glide.oy * k); }
      }
      if (force || Math.abs(sx - this.lastMove.x) > 1e-4 || Math.abs(sy - this.lastMove.y) > 1e-4) {
        actions.push({ t: 'move', x: sx, y: sy });
        this.lastMove = { x: sx, y: sy };
      }
    };
    for (const e of events) {
      const finger = e.finger || 'index';
      switch (e.type) {
        case 'move':
        case 'drag':
          if (this.pending) {
            const p = this.pending;
            if (Math.hypot(e.x - p.x, e.y - p.y) > DRAG_COMMIT || now - p.t > DRAG_HOLD_MS) {
              this.pending = null;
              move(p.x, p.y, true);
              actions.push({ t: 'down', b: 'left' });
              this.dragging = true;
              cues.push('drag');
            } else break; // keep the cursor parked on the press point
          }
          move(e.x, e.y);
          break;
        case 'handfound':
          this.fist.stop();
          this.glide = null;
          move(e.x, e.y, true);
          cues.push('found');
          break;
        case 'handlost':
          this.pending = null;
          this.endDrag(actions);
          this.fist.stop();
          this.flick.reset();
          cues.push('lost');
          break;
        case 'pinchstart':
          this.pinchStartT = now;
          if (curled && finger !== 'index') this.lastFistT = now;
          if (this.nearFist) break;
          cues.push(finger === 'index' ? 'press' : finger === 'middle' ? 'press-right' : 'press-zoom');
          break;
        case 'pinch':
          // A tap (pinch + release without moving). Click where the pinch began.
          if (finger === 'index' && g.leftClick && !this.nearFist && now - this.lastFistT > FIST_GUARD_MS) {
            move(e.x, e.y, true);
            actions.push({ t: 'click', b: 'left' });
            cues.push('click');
          }
          break;
        case 'rightclick':
          // A real right click keeps the index up; a hand with every finger curled is a fist on its way open or shut.
          if (g.rightClick && !this.nearFist && now - this.lastFistT > FIST_GUARD_MS && !curled && !this.fist.active) {
            move(e.x, e.y, true);
            actions.push({ t: 'click', b: 'right' });
            cues.push('right-click');
          }
          break;
        case 'dragstart':
          if (finger === 'index' && !this.dragging && !this.pending && !this.nearFist) {
            if (g.drag) this.pending = { x: e.x, y: e.y, t: now };
            else if (g.leftClick) this.pending = { x: e.x, y: e.y, t: Infinity };
          }
          break;
        case 'dragend':
        case 'pinchend':
          if (this.pending && (finger === 'index' || e.type === 'dragend')) {
            // Released before really moving: that was a click.
            const p = this.pending;
            this.pending = null;
            // Closing into a fist passes through a pinch: that release is never a click.
            if (g.leftClick && !fistPose && now - this.lastFistT > FIST_GUARD_MS) {
              move(p.x, p.y, true);
              actions.push({ t: 'click', b: 'left' });
              cues.push('click');
            }
          }
          if (finger === 'index' || e.type === 'dragend') this.endDrag(actions);
          break;
        case 'zoomstart':
          this.zoomAcc = 0;
          if (g.zoom) cues.push('zoom');
          break;
        case 'zoom':
          if (g.zoom && !this.nearFist && !this.fist.active && !curled) this.zoomBy(e.delta || 0, actions);
          break;
      }
    }
    return { actions, cues };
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
    return u ? [{ t: 'scroll', dx: 0, dy: u }] : [];
  }

  /** Stop everything (pause, hand lost, settings change). */
  reset(): InputAction[] {
    const a: InputAction[] = [];
    this.pending = null;
    this.endDrag(a);
    this.fist.stop();
    this.flick.reset();
    this.glide = null;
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
  };
  if ('sensitivity' in supported) o.sensitivity = (s.sensitivity - 1) / 9;
  else o.zone = { adaptive: true, scale: 5 * Math.pow(0.84, s.sensitivity - 1), recenter: 0.12 };
  if ('pinchAt' in supported) {
    // The desktop has its own click-threshold slider, so sensitivity only drives reach + flicks there:
    // cancel the engine's sensitivity shift on the pinch threshold.
    const k = (s.sensitivity - 1) / 9 - 0.5;
    o.pinchAt = s.pinchAt / 100 + k * 0.3;
    o.pinchRelease = Math.max(0.4, s.pinchAt / 100 - 0.2);
    o.fingers = { index: s.gestures.leftClick || s.gestures.drag, middle: s.gestures.rightClick, pinky: s.gestures.zoom };
  } else {
    // Old engine: closure = (1.1 - ratio) / (1.1 - pinchEnter). Fire when the fingers are pinchAt % closed.
    const enter = 1.1 - (s.pinchAt / 100) * 0.75;
    o.pinchEnter = enter;
    o.pinchExit = enter + 0.15;
  }
  return o;
}
