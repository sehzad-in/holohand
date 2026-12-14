import { GestureEngine, defaultEngineOptions } from './engine';
import { Overlay, type OverlayOptions } from './overlay';
import { Synthesizer, clickableOf, hitTest } from './synthetic';
import { loadTracker, openCamera, PERF, type PerfMode, type Tracker, type TrackerConfig } from './tracker';
import type { EngineOptions, GestureEvent, HandInput } from './types';

export type { EngineOptions, EngineState, GestureEvent, HandInput, Landmark, Pose, SwipeDirection } from './types';
export { GestureEngine, defaultEngineOptions } from './engine';
export { OneEuro } from './one-euro';
export { features, classify } from './features';

export const version = '0.1.0';

export interface HoloHandOptions extends TrackerConfig {
  /** Use the webcam. Set false to drive HoloHand yourself with `feed()`. Default true. */
  camera: boolean;
  /** Show the camera preview with skeleton overlay, or choose a corner. Default 'bottom-right'. */
  preview: OverlayOptions['preview'];
  /** Show the glowing hologram cursor. Default true. */
  cursor: boolean;
  /** Dispatch synthetic pointer / mouse / wheel events so existing sites work with zero code. Default true. */
  synthetic: boolean;
  /** Map swipes to Arrow key presses (great for slides and carousels). Default true. */
  swipeKeys: boolean;
  /** Map two-hand pinch-and-stretch to ctrl+wheel zoom events (maps, image viewers). Default true. */
  twoHandZoom: boolean;
  /** Gently pull the cursor toward small buttons and links under it. Default true. */
  magnetic: boolean;
  /** Ask before turning the camera on, with a privacy explainer. Default true. */
  explainer: boolean;
  /** First-run gesture hints. Default true. */
  coach: boolean;
  /** "Made with HoloHand" corner badge. Default false. */
  badge: boolean;
  /** Glowing cursor trail (off automatically with prefers-reduced-motion). Default true. */
  trail: boolean;
  /** 'auto' starts balanced and drops to 'low' (480x360 @ 30 fps) on slow machines. Default 'auto'. */
  performance: 'auto' | PerfMode;
  /** Accent colour for cursor and skeleton. */
  color: string;
  /** Gesture engine tuning. */
  engine: Partial<EngineOptions>;
}

export type Status = 'idle' | 'explainer' | 'loading' | 'running' | 'paused' | 'fallback' | 'error' | 'stopped';
type Listener = (detail: Record<string, unknown>) => void;

const DEFAULTS: HoloHandOptions = {
  camera: true, preview: 'bottom-right', cursor: true, synthetic: true, swipeKeys: true, twoHandZoom: true,
  magnetic: true, explainer: true, coach: true, badge: false, trail: true, performance: 'auto', color: '#8ff5e1',
  engine: {}, numHands: 2,
};

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const ARROW: Record<string, string> = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' };

async function cameraGranted(): Promise<boolean> {
  try {
    const p = await navigator.permissions.query({ name: 'camera' as PermissionName });
    return p.state === 'granted';
  } catch {
    return false;
  }
}

class Controller {
  o: HoloHandOptions;
  status: Status = 'idle';
  engine: GestureEngine;
  overlay!: Overlay;
  synth = new Synthesizer();
  tracker: Tracker | null = null;
  stream: MediaStream | null = null;
  fps = 0;
  perf: PerfMode;
  private listeners = new Map<string, Set<Listener>>();
  private raf = 0;
  private lastVT = -1;
  private lastDetect = 0;
  private slowSince = 0;
  private startedAt = 0;
  private cur = { x: innerWidth / 2, y: innerHeight / 2, tx: innerWidth / 2, ty: innerHeight / 2, vx: 0, vy: 0, t: 0, hover: false };
  private hoverEl: Element | null = null;
  private inertia = { vx: 0, vy: 0, lt: 0, active: false };
  private coachStage = 0;
  private prevScale = 1;
  private visible = false;
  private hands: HandInput[] = [];

  constructor(opts: Partial<HoloHandOptions>) {
    this.o = { ...DEFAULTS, ...opts, engine: { ...opts.engine } };
    this.engine = new GestureEngine({ ...defaultEngineOptions, ...this.o.engine });
    // Auto starts at full camera rate and only steps down if the device can't keep up.
    this.perf = this.o.performance === 'auto' ? 'quality' : this.o.performance;
  }

  on(type: string, fn: Listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
    return () => this.listeners.get(type)?.delete(fn);
  }

  emit(type: string, detail: Record<string, unknown>, target?: EventTarget | null) {
    const t = target && (target as Node).isConnected ? target : document;
    t.dispatchEvent(new CustomEvent('holohand:' + type, { detail, bubbles: true, composed: true }));
    this.listeners.get(type)?.forEach((fn) => fn(detail));
    this.listeners.get('*')?.forEach((fn) => fn({ ...detail, type }));
  }

  async start(): Promise<Status> {
    const o = this.o;
    this.overlay = new Overlay({ color: o.color, preview: o.camera ? o.preview : false, cursor: o.cursor, badge: o.badge, trail: o.trail, reducedMotion: reduced() });
    addEventListener('keydown', this.onKey, true);
    this.raf = requestAnimationFrame(this.tick);
    if (!o.camera) return this.set('running');
    return this.enableCamera(o.explainer);
  }

  private set(s: Status) {
    this.status = s;
    this.emit('status', { status: s });
    return s;
  }

  async enableCamera(ask: boolean): Promise<Status> {
    const o = this.o;
    if (ask && !(await cameraGranted())) {
      this.set('explainer');
      if (!(await this.overlay.explain())) return this.fallback('declined');
    }
    this.set('loading');
    this.overlay.showPreview(!!o.preview);
    if (o.coach) this.overlay.coach('Waking up hand tracking…');
    const tracker = this.tracker ? Promise.resolve(this.tracker) : loadTracker(o);
    try {
      this.stream = await openCamera(this.overlay.video, this.perf);
    } catch (e) {
      tracker.catch(() => {});
      const n = (e as Error).name;
      return this.fallback(n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : n === 'NotReadableError' || n === 'AbortError' ? 'busy' : 'unavailable');
    }
    try {
      this.tracker = await tracker;
    } catch (e) {
      this.emit('error', { message: String((e as Error).message || e) });
      this.stopCamera();
      this.overlay.coach(null);
      this.overlay.toast('Hand tracking failed to load. The mouse still works.', 6000);
      return this.set('error');
    }
    if (this.status === 'stopped') return this.status;
    this.startedAt = performance.now();
    this.emit('ready', { delegate: this.tracker.delegate, performance: this.perf });
    if (o.coach && this.coachStage === 0) this.overlay.coach('✋ Raise your hand to the camera');
    return this.set('running');
  }

  private fallback(reason: string): Status {
    this.overlay.showPreview(false);
    this.overlay.coach(null);
    const msg = reason === 'declined' ? 'No problem: the mouse works as usual. Alt+H tries hands.'
      : reason === 'denied' ? 'Camera blocked. Allow it, then press Alt+H. The mouse still works.'
      : reason === 'busy' ? 'Camera busy in another app. Close it, then press Alt+H.'
      : 'No camera found. Mouse and keyboard still work.';
    this.overlay.toast(msg, 6500);
    this.emit('fallback', { reason });
    return this.set('fallback');
  }

  private stopCamera() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.engine.reset();
    this.overlay?.showPreview(false);
  }

  async toggle(): Promise<Status> {
    if (this.status === 'running' && this.o.camera) {
      this.stopCamera();
      this.visible = false;
      this.overlay.toast('Hand control paused. Alt+H to resume.');
      return this.set('paused');
    }
    if (['paused', 'fallback', 'error'].includes(this.status)) return this.enableCamera(false);
    return this.status;
  }

  stop() {
    this.set('stopped');
    cancelAnimationFrame(this.raf);
    removeEventListener('keydown', this.onKey, true);
    this.synth.cancel();
    this.stopCamera();
    this.tracker?.close();
    this.tracker = null;
    this.overlay?.destroy();
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.altKey && (e.code === 'KeyH' || e.key.toLowerCase() === 'h') && e.isTrusted) {
      e.preventDefault();
      this.toggle();
    }
  };

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const v = this.overlay.video;
    if (this.tracker && this.stream && this.status === 'running' && v.readyState >= 2 && v.currentTime !== this.lastVT && now - this.lastDetect >= 1000 / PERF[this.perf].fps - 4) {
      const dt = now - this.lastDetect;
      this.lastVT = v.currentTime;
      this.lastDetect = now;
      let hands: HandInput[] = [];
      try {
        hands = this.tracker.detect(v, now);
      } catch (e) {
        this.emit('error', { message: String(e) });
      }
      if (dt < 1000) this.fps = this.fps ? this.fps * 0.9 + (1000 / dt) * 0.1 : 1000 / dt;
      this.autoPerf(now);
      this.process(hands, now);
    }
    this.render(now);
  };

  private autoPerf(now: number) {
    if (this.o.performance !== 'auto' || this.perf === 'low' || now - this.startedAt < 4000) return;
    if (this.fps >= 17) { this.slowSince = 0; return; }
    if (!this.slowSince) this.slowSince = now;
    if (now - this.slowSince > 3000) {
      this.perf = 'low';
      const p = PERF.low;
      this.stream?.getVideoTracks()[0]?.applyConstraints({ width: { ideal: p.w }, height: { ideal: p.h } }).catch(() => {});
      this.overlay.toast('Performance mode on for a smoother experience.');
      this.emit('performance', { mode: 'low' });
    }
  }

  /** Run one frame of hand detections through the engine and out to the page. */
  process(hands: HandInput[], t: number) {
    this.hands = hands;
    this.listeners.get('frame')?.forEach((fn) => fn({ hands, t }));
    this.engine.screenAspect = innerWidth / innerHeight;
    const events = this.engine.update(hands, t);
    const tapped = events.some((e) => e.type === 'pinch');
    for (const ev of events) this.handle(ev, tapped, t);
    if (this.o.preview && this.o.camera) this.overlay.drawSkeleton(hands, this.engine.o.mirror, this.fps, this.tracker ? this.tracker.delegate : '');
  }

  private handle(ev: GestureEvent, tapped: boolean, t: number) {
    const o = this.o, W = innerWidth, H = innerHeight;
    let px = ev.x * W, py = ev.y * H;
    const syn = o.synthetic;
    switch (ev.type) {
      case 'move': {
        const hit = hitTest(px, py);
        const cl = hit ? clickableOf(hit.el) : null;
        if (o.magnetic && cl && hit!.doc === document) {
          const r = cl.getBoundingClientRect();
          if (r.width < 240 && r.height < 120) {
            px += (r.left + r.width / 2 - px) * 0.3;
            py += (r.top + r.height / 2 - py) * 0.3;
          }
        }
        if (cl !== this.hoverEl) {
          this.hoverEl?.removeAttribute('data-holohand-hover');
          cl?.setAttribute('data-holohand-hover', '');
          this.hoverEl = cl;
        }
        const c = this.cur, dt = Math.max(16, t - c.t);
        // Velocity of the target, for predicting between camera frames (detection often runs at 15-30 fps).
        c.vx = c.vx * 0.5 + ((px - c.tx) / dt) * 0.5;
        c.vy = c.vy * 0.5 + ((py - c.ty) / dt) * 0.5;
        c.t = t;
        c.tx = px;
        c.ty = py;
        c.hover = !!cl;
        if (syn) this.synth.move(px, py);
        break;
      }
      case 'handfound':
        this.visible = true;
        this.cur.x = this.cur.tx = px;
        this.cur.y = this.cur.ty = py;
        this.cur.vx = this.cur.vy = 0;
        if (o.coach && this.coachStage === 0) { this.coachStage = 1; this.overlay.coach('🤏 Thumb + index to click  ·  thumb + middle to right-click'); }
        break;
      case 'handlost':
        this.visible = false;
        this.hoverEl?.removeAttribute('data-holohand-hover');
        this.hoverEl = null;
        break;
      case 'pinchstart':
        px = this.cur.tx; py = this.cur.ty;
        // Only index pinches press the left button; middle is right click, pinky is zoom.
        if (syn && ev.finger === 'index') this.synth.press(px, py);
        break;
      case 'pinchend':
        px = this.cur.tx; py = this.cur.ty;
        if (syn && ev.finger === 'index') this.synth.release(px, py, tapped);
        break;
      case 'rightclick':
        px = this.cur.tx; py = this.cur.ty;
        if (syn) this.synth.context(px, py);
        this.overlay.ripple(px, py);
        break;
      case 'zoom':
        if (syn && o.twoHandZoom && Math.abs(ev.delta) > 0.001) this.synth.scroll(px, py, 0, -ev.delta * 400, true);
        break;
      case 'dragend':
      case 'twohandend':
      case 'pinch':
        if (ev.type === 'pinch') {
          px = this.cur.tx; py = this.cur.ty;
          this.overlay.ripple(px, py);
        }
        if (o.coach && this.coachStage === 1) {
          this.coachStage = 2;
          this.overlay.coach('✋ Open palm to scroll  ·  👋 Flick to swipe  ·  🤙 Thumb + pinky, move up or down to zoom');
          setTimeout(() => this.coachStage === 2 && (this.overlay.coach(null), (this.coachStage = 3)), 5000);
        }
        break;
      case 'scroll': {
        const dx = ev.dx * W, dy = ev.dy * H;
        if (syn) this.synth.scroll(px, py, dx, dy);
        const dt = Math.max(8, t - this.inertia.lt);
        this.inertia = { vx: dx / dt, vy: dy / dt, lt: t, active: false };
        break;
      }
      case 'swipe':
        if (syn && o.swipeKeys) this.synth.key(ARROW[ev.direction]);
        break;
      case 'twohandstart':
        this.prevScale = 1;
        break;
      case 'twohand':
        if (syn && o.twoHandZoom && ev.scale > 0) {
          const d = -Math.log(ev.scale / this.prevScale) * 400;
          if (Math.abs(d) > 0.5) { this.synth.scroll(px, py, 0, d, true); this.prevScale = ev.scale; }
        }
        break;
    }
    if (ev.type !== 'scroll' && this.engine.state.scrolling === false && this.inertia.vy && !this.inertia.active && !reduced()) {
      this.inertia.active = true;
      this.inertia.lt = performance.now();
    }
    this.emit(ev.type, { ...ev, clientX: px, clientY: py }, ev.type === 'move' ? null : this.hoverEl || hitTest(px, py)?.el);
  }

  private render(now: number) {
    const c = this.cur, s = this.engine.state;
    const k = reduced() ? 1 : 0.55;
    // Lead the target by up to 40 ms along its velocity, so the cursor doesn't stall and jump between camera frames.
    const lead = s.pinching || s.scrolling ? 0 : Math.min(40, Math.max(0, now - c.t));
    const tx = c.tx + c.vx * lead, ty = c.ty + c.vy * lead;
    c.x += (tx - c.x) * k;
    c.y += (ty - c.y) * k;
    this.overlay.setCursor({ ...s, visible: this.visible, hover: c.hover }, c.x, c.y);
    const i = this.inertia;
    if (i.active) {
      const dt = Math.min(50, now - i.lt);
      i.lt = now;
      if (this.o.synthetic) this.synth.scroll(c.x, c.y, i.vx * dt, i.vy * dt);
      const f = Math.pow(0.93, dt / 16);
      i.vx *= f;
      i.vy *= f;
      if (Math.hypot(i.vx, i.vy) < 0.03 || s.scrolling) { i.active = false; i.vx = i.vy = 0; }
    }
  }

  get snapshot() {
    return { status: this.status, fps: Math.round(this.fps), delegate: this.tracker?.delegate, performance: this.perf, clientX: this.cur.x, clientY: this.cur.y, ...this.engine.state, handsData: this.hands };
  }
}

let ctl: Controller | null = null;
const pending: [string, Listener][] = [];

/** Start HoloHand. Resolves with the resulting status ('running', 'fallback', ...). */
export function start(options: Partial<HoloHandOptions> = {}): Promise<Status> {
  if (ctl && ctl.status !== 'stopped') return Promise.resolve(ctl.status);
  ctl = new Controller(options);
  for (const [t, fn] of pending.splice(0)) ctl.on(t, fn);
  return ctl.start();
}
export function stop(): void { ctl?.stop(); ctl = null; }
export function toggle(): Promise<Status> { return ctl ? ctl.toggle() : start(); }
/** Subscribe to a gesture ('pinch', 'swipe', 'twohand', '*', or 'frame' for raw landmarks). Returns an unsubscribe function. */
export function on(type: string, fn: Listener): () => void {
  if (ctl) return ctl.on(type, fn);
  pending.push([type, fn]);
  return () => { const i = pending.findIndex((p) => p[1] === fn); if (i >= 0) pending.splice(i, 1); };
}
/** Feed landmarks from your own tracker (use with `camera: false`). */
export function feed(hands: HandInput[], t: number = performance.now()): void { ctl?.process(hands, t); }
export function setOptions(o: Partial<HoloHandOptions>): void {
  if (!ctl) return;
  Object.assign(ctl.o, o);
  if (o.engine) ctl.engine.setOptions(o.engine);
  if (o.badge !== undefined) ctl.overlay.setBadge(o.badge);
}
export function getState() { return ctl ? ctl.snapshot : { status: 'idle' as Status }; }

const HoloHand = { start, stop, toggle, on, feed, setOptions, getState, version, GestureEngine, get state() { return getState(); } };
export default HoloHand;
