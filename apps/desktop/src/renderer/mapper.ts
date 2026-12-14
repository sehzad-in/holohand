/**
 * Desktop mapper: turns HoloHand GestureEngine events into OS input actions.
 * Pure and DOM-free so it is unit-tested with recorded event streams.
 *
 *   index + thumb pinch, tap     → left click (double-tap = double-click)
 *   index + thumb pinch, move    → left drag
 *   middle + thumb pinch, tap    → right click
 *   pinky + thumb pinch, move    → zoom (Ctrl + wheel): up = in, down = out
 *   open palm, move              → scroll (with momentum)
 *   flick                        → swipe action (arrows, back/forward, desktops, media)
 *   two hands pinching, stretch  → zoom
 */
import type { InputAction, Settings, SwipeAction } from '../shared/types';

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
/** Screen fraction a pinched hand must travel before a drag presses the button, or hold time. */
const DRAG_COMMIT = 0.04;
const DRAG_HOLD_MS = 900;

export class DesktopMapper {
  private dragging = false;
  /** Engine said "drag" but the hand has barely moved yet: hold off pressing so a shaky pinch is still a click. */
  private pending: { x: number; y: number; t: number } | null = null;
  private lastMove = { x: -1, y: -1 };
  private zoomAcc = 0;
  private prevTwoScale = 1;
  private momentum = { vx: 0, vy: 0, t: 0, active: false };
  private lastScrollT = 0;

  constructor(public s: Settings) {}

  /** Engine 0..1 → screen 0..1 with an edge margin so corners are reachable without leaving the camera. */
  static edge(v: number): number {
    const r = (v - EDGE) / (1 - 2 * EDGE);
    return r < 0 ? 0 : r > 1 ? 1 : r;
  }

  /** Windows wheel units for a normalized scroll delta (engine scroll dy ≈ fraction of the active zone). */
  private wheel(d: number): number {
    const speed = 0.4 + this.s.scrollSpeed * 0.16; // 1 → 0.56, 5 → 1.2, 10 → 2
    const units = d * 1400 * speed;
    return this.s.naturalScroll ? -units : units;
  }

  map(events: EngineEvent[], now: number): MapperOut {
    const actions: InputAction[] = [], cues: string[] = [];
    const g = this.s.gestures;
    const move = (x: number, y: number, force = false) => {
      const sx = DesktopMapper.edge(x), sy = DesktopMapper.edge(y);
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
          this.momentum.active = false;
          move(e.x, e.y, true);
          cues.push('found');
          break;
        case 'handlost':
          this.pending = null;
          this.endDrag(actions);
          this.momentum.active = false;
          cues.push('lost');
          break;
        case 'pinchstart':
          cues.push(finger === 'index' ? 'press' : finger === 'middle' ? 'press-right' : 'press-zoom');
          break;
        case 'pinch':
          // A tap (pinch + release without moving). Click where the pinch began.
          if (finger === 'index' && g.leftClick) {
            move(e.x, e.y, true);
            actions.push({ t: 'click', b: 'left' });
            cues.push('click');
          }
          break;
        case 'rightclick':
          if (g.rightClick) {
            move(e.x, e.y, true);
            actions.push({ t: 'click', b: 'right' });
            cues.push('right-click');
          }
          break;
        case 'dragstart':
          if (finger === 'index' && !this.dragging && !this.pending) {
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
            if (g.leftClick) {
              move(p.x, p.y, true);
              actions.push({ t: 'click', b: 'left' });
              cues.push('click');
            }
          }
          if (finger === 'index' || e.type === 'dragend') this.endDrag(actions);
          break;
        case 'scroll':
          if (g.scroll) {
            // Vertical only: sideways palm motion is reserved for flicks (and rarely wanted on a desktop).
            const wx = 0, wy = this.wheel(e.dy || 0);
            if (wy) actions.push({ t: 'scroll', dx: 0, dy: wy });
            const dt = Math.max(8, now - this.lastScrollT);
            if (now - this.lastScrollT < 120) {
              this.momentum.vx = this.momentum.vx * 0.5 + (-wx / dt) * 0.5;
              this.momentum.vy = this.momentum.vy * 0.5 + (wy / dt) * 0.5;
            } else { this.momentum.vx = -wx / dt; this.momentum.vy = wy / dt; }
            this.lastScrollT = now;
            this.momentum.active = false;
          }
          break;
        case 'pose':
          // Leaving open palm after a scroll lets the page glide, like a flicked touchpad.
          if (g.scroll && now - this.lastScrollT < 90 && Math.hypot(this.momentum.vx, this.momentum.vy) > 0.4) {
            this.momentum.active = true;
            this.momentum.t = now;
          }
          break;
        case 'swipe': {
          if (!g.swipe || this.s.swipeAction === 'off' || !e.direction) break;
          const combo = SWIPES[this.s.swipeAction][e.direction];
          if (combo) { actions.push({ t: 'keys', combo }); cues.push('swipe-' + e.direction); }
          this.momentum.active = false;
          this.momentum.vx = this.momentum.vy = 0;
          break;
        }
        case 'zoomstart':
          this.zoomAcc = 0;
          if (g.zoom) cues.push('zoom');
          break;
        case 'zoom':
          if (g.zoom) this.zoomBy(e.delta || 0, actions);
          break;
        case 'twohandstart':
          this.prevTwoScale = 1;
          this.zoomAcc = 0;
          break;
        case 'twohand':
          if (g.zoom && e.scale && e.scale > 0) {
            this.zoomBy(Math.log(e.scale / this.prevTwoScale), actions);
            this.prevTwoScale = e.scale;
          }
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

  /** Call every animation frame: emits scroll momentum. */
  tick(now: number): InputAction[] {
    const m = this.momentum;
    if (!m.active) return [];
    const dt = Math.min(50, now - m.t);
    m.t = now;
    const out: InputAction[] = [{ t: 'scroll', dx: m.vx * dt, dy: m.vy * dt }];
    const f = Math.pow(0.92, dt / 16);
    m.vx *= f; m.vy *= f;
    if (Math.hypot(m.vx, m.vy) < 0.05) m.active = false;
    return out;
  }

  /** Stop everything (pause, hand lost, settings change). */
  reset(): InputAction[] {
    const a: InputAction[] = [];
    this.pending = null;
    this.endDrag(a);
    this.momentum.active = false;
    this.zoomAcc = 0;
    return a;
  }

  get isDragging() { return this.dragging; }
}

/** Settings → GestureEngine options. Works with both the current engine and the finger-aware one. */
export function engineOptions(s: Settings, supported: Record<string, unknown>): Record<string, unknown> {
  const o: Record<string, unknown> = {
    smoothing: { minCutoff: 1.4 * Math.pow(0.78, s.smoothing - 5), beta: 8 },
    swipe: s.gestures.swipe && s.swipeAction !== 'off',
    palmScroll: s.gestures.scroll,
    twoHand: s.gestures.zoom,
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
