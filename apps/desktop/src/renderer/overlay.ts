/**
 * Engine host. Runs in the full-screen, click-through overlay window:
 * camera → MediaPipe HandLandmarker → GestureEngine (shared with the web library) → DesktopMapper → OS input.
 * Also draws the glowing halo that follows the real cursor.
 */
import { GestureEngine, defaultEngineOptions } from 'holohand/engine';
import { loadTracker, type Tracker } from 'holohand/tracker';
import type { HandInput } from 'holohand/types';
import { DesktopMapper, engineOptions, type EngineEvent } from './mapper';
import { palmSample } from './hand-gestures';
import { Sounds } from './sounds';
import type { DesktopApi } from '../preload/preload';
import type { InputAction, PerfMode, Settings, Telemetry } from '../shared/types';

declare global { interface Window { holohand: DesktopApi; __hh?: unknown } }
const api = window.holohand;

const CAPTURE: Record<PerfMode, { w: number; h: number; fps: number; hands: number }> = {
  quality: { w: 640, h: 480, fps: 60, hands: 1 },
  balanced: { w: 640, h: 480, fps: 30, hands: 1 },
  battery: { w: 480, h: 360, fps: 15, hands: 1 },
};

let settings: Settings;
let engine: GestureEngine;
let mapper: DesktopMapper;
let tracker: Tracker | null = null;
let trackerHands = 0;
let stream: MediaStream | null = null;
let running = false;
let generation = 0;
let fps = 0;
let lastFrameT = 0;
let lastTelemetry = 0;
let gestureLabel = '';
let gestureUntil = 0;
let lastHands: HandInput[] = [];
let status: Telemetry['status'] = 'loading';
let statusMsg = '';
const sounds = new Sounds();

// ---------- cursor halo ----------
const canvas = document.getElementById('halo') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const cur = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, vx: 0, vy: 0, t: 0, visible: false, alpha: 0, lastSent: { x: -1, y: -1 } };
const ripples: { x: number; y: number; t: number; color: string }[] = [];
const FINGER_COLOR: Record<string, string> = { index: '#8ff5e1', middle: '#ffc27a', pinky: '#ff8fd8' };

// The glow lives in a small canvas that follows the cursor (not a full-screen canvas): a few hundred KB instead of
// tens of MB of GPU memory on a 4K screen, and nothing is drawn at all while there's no hand.
const HALO = 128;
function resize() {
  const dpr = devicePixelRatio || 1;
  canvas.width = Math.round(HALO * dpr);
  canvas.height = Math.round(HALO * dpr);
  canvas.style.width = canvas.style.height = HALO + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);
resize();
let haloIdle = true;

function drawHalo(now: number) {
  const show = settings?.halo && settings.enabled && cur.visible;
  cur.alpha += ((show ? 1 : 0) - cur.alpha) * 0.2;
  if (cur.alpha < 0.02 && !ripples.length) {
    if (!haloIdle) { ctx.clearRect(0, 0, HALO, HALO); canvas.style.display = 'none'; haloIdle = true; }
    return;
  }
  if (haloIdle) { canvas.style.display = ''; haloIdle = false; }
  const W = innerWidth, H = innerHeight;
  // Canvas is centred on the cursor; everything below is drawn relative to that centre.
  const cx = cur.x * W, cy = cur.y * H;
  canvas.style.transform = `translate(${Math.round(cx - HALO / 2)}px, ${Math.round(cy - HALO / 2)}px)`;
  ctx.clearRect(0, 0, HALO, HALO);
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i], k = (now - r.t) / 450;
    if (k >= 1) { ripples.splice(i, 1); continue; }
    ctx.beginPath();
    ctx.arc(r.x * W - cx + HALO / 2, r.y * H - cy + HALO / 2, 14 + k * 34, 0, Math.PI * 2);
    ctx.strokeStyle = r.color;
    ctx.globalAlpha = (1 - k) * 0.9;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  if (cur.alpha < 0.02) { ctx.globalAlpha = 1; return; }
  const s = engine?.state as unknown as { pinch: number; fingers?: number[]; scrolling: boolean; dragging: boolean; pose: string };
  const fingers = s?.fingers || [s?.pinch || 0, 0, 0, 0];
  const x = HALO / 2, y = HALO / 2;
  const thr = (engine?.state as unknown as { threshold?: number })?.threshold ?? (settings?.pinchAt ?? 85) / 100;
  // Strongest finger decides colour + progress ring.
  const names = ['index', 'middle', 'ring', 'pinky'];
  let fi = 0;
  for (const i of [1, 3]) if (fingers[i] > fingers[fi]) fi = i;
  const prog = Math.min(1, fingers[fi] / thr);
  const col = FINGER_COLOR[names[fi]] || FINGER_COLOR.index;
  ctx.globalAlpha = cur.alpha;
  ctx.shadowColor = col;
  ctx.shadowBlur = 14;
  // Outer ring shrinks as the pinch closes.
  const R = s?.dragging ? 15 : 22 - prog * 8;
  ctx.beginPath();
  ctx.arc(x, y, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(233,222,252,.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (prog > 0.05) {
    ctx.beginPath();
    ctx.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  if (mapper?.fist.active || mapper?.fist.momentum) {
    ctx.fillStyle = col;
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x - 6, y + d * (R + 6));
      ctx.lineTo(x + 6, y + d * (R + 6));
      ctx.lineTo(x, y + d * (R + 13));
      ctx.fill();
    }
  }
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}

// ---------- OS input with sub-frame interpolation ----------
function send(actions: InputAction[]) {
  if (!actions.length || !settings.enabled) return;
  const out: InputAction[] = [];
  for (const a of actions) {
    if (a.t === 'move') {
      // Target velocity, used to lead the cursor between camera frames.
      const now = performance.now(), dt = Math.max(16, now - cur.t);
      cur.vx = cur.vx * 0.5 + ((a.x - cur.tx) / dt) * 0.5;
      cur.vy = cur.vy * 0.5 + ((a.y - cur.ty) / dt) * 0.5;
      cur.t = now;
      cur.tx = a.x; cur.ty = a.y;
      continue;
    }
    // Anything that acts at a point snaps the cursor to its target first.
    if (a.t === 'click' || a.t === 'down') {
      cur.x = cur.tx; cur.y = cur.ty;
      out.push({ t: 'move', x: cur.x, y: cur.y });
      cur.lastSent = { x: cur.x, y: cur.y };
    }
    out.push(a);
  }
  if (out.length) api.input(out);
}

let lastAnim = performance.now();
function animate(now: number) {
  requestAnimationFrame(animate);
  const dt = Math.min(64, now - lastAnim);
  lastAnim = now;
  if (settings?.enabled && cur.visible) {
    // ~45 ms time constant: a smooth glide that hides the camera's 30 fps stepping.
    const k = 1 - Math.exp(-dt / 45);
    // Lead the target by up to 40 ms along its velocity (not while pinching, so clicks land where aimed).
    const st = engine?.state as unknown as { pinching?: boolean; scrolling?: boolean } | undefined;
    const lead = st?.pinching || mapper?.fist.active ? 0 : Math.min(16, Math.max(0, now - cur.t));
    const tx = Math.min(1, Math.max(0, cur.tx + cur.vx * lead)), ty = Math.min(1, Math.max(0, cur.ty + cur.vy * lead));
    cur.x += (tx - cur.x) * k;
    cur.y += (ty - cur.y) * k;
    if (Math.abs(cur.x - cur.lastSent.x) > 0.0002 || Math.abs(cur.y - cur.lastSent.y) > 0.0002) {
      cur.lastSent = { x: cur.x, y: cur.y };
      api.input([{ t: 'move', x: cur.x, y: cur.y }]);
    }
    const m = mapper?.tick(now);
    if (m?.length) api.input(m);
  }
  drawHalo(now);
}
requestAnimationFrame(animate);

// ---------- pipeline ----------
function cue(name: string) {
  if (name === 'grab') sounds.play('grab');
  if (['click', 'right-click', 'drag', 'zoom'].includes(name) || name.startsWith('swipe-')) {
    gestureLabel = name;
    gestureUntil = performance.now() + 900;
    sounds.play(name);
    const color = name === 'right-click' ? FINGER_COLOR.middle : name === 'zoom' ? FINGER_COLOR.pinky : FINGER_COLOR.index;
    if (name !== 'zoom') ripples.push({ x: cur.tx, y: cur.ty, t: performance.now(), color });
  }
}

function filterHands(hands: HandInput[]): HandInput[] {
  if (settings.hand === 'auto' || hands.length === 0) return hands;
  // MediaPipe labels handedness as if the image were mirrored; raw webcam frames are not, so labels swap.
  const want = settings.hand === 'right' ? 'Left' : 'Right';
  const f = hands.filter((h) => h.handedness === want);
  return f.length ? f : hands.length === 1 ? hands : [];
}

function process(hands: HandInput[], t: number) {
  hands = filterHands(hands);
  lastHands = hands;
  const events = engine.update(hands, t) as unknown as EngineEvent[];
  const palm = hands.length ? palmSample(hands[0].landmarks, t, engine.o.aspect) : null;
  const { actions, cues } = mapper.map(events, t, palm, engine.state.pose === 'fist');
  for (const e of events) {
    if (e.type === 'handfound') cur.visible = true;
    if (e.type === 'handlost') cur.visible = false;
  }
  if (engine.state.hands > 0) cur.visible = true;
  send(actions);
  for (const c of cues) cue(c);
  if (t - lastTelemetry > 45) {
    lastTelemetry = t;
    telemetry();
  }
}

function telemetry() {
  const s = engine?.state as unknown as Record<string, unknown> | undefined;
  const fingers = (s?.fingers as number[]) || [Number(s?.pinch || 0), 0, 0, 0];
  api.telemetry({
    fps: Math.round(fps),
    delegate: tracker?.delegate || '',
    hands: Number(s?.hands || 0),
    pose: String(s?.pose || 'none'),
    gesture: performance.now() < gestureUntil ? gestureLabel : '',
    fingers,
    x: cur.x,
    y: cur.y,
    landmarks: lastHands.map((h) => h.landmarks.map((p) => ({ x: p.x, y: p.y }))),
    status,
    message: statusMsg,
  });
}

function setStatus(s: Telemetry['status'], msg = '') {
  status = s;
  statusMsg = msg;
  telemetry();
}

async function startCamera() {
  const gen = ++generation;
  const cap = CAPTURE[settings.performance];
  setStatus('loading', 'Waking up hand tracking…');
  try {
    if (!tracker || trackerHands !== cap.hands) {
      tracker?.close();
      const info = await api.info();
      tracker = await loadTracker({ assetsBase: new URL('./mediapipe/', location.href).href, numHands: cap.hands, delegate: info.delegate || undefined });
      trackerHands = cap.hands;
    }
    const s = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        deviceId: settings.cameraId ? { exact: settings.cameraId } : undefined,
        width: { ideal: cap.w }, height: { ideal: cap.h }, frameRate: { ideal: cap.fps, max: cap.fps },
      },
    });
    if (gen !== generation) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s;
  } catch (e) {
    const name = (e as Error).name;
    if (name === 'NotAllowedError') setStatus('denied', 'Camera blocked. On Windows: Settings → Privacy & security → Camera → allow desktop apps.');
    else if (name === 'NotFoundError' || name === 'OverconstrainedError') setStatus('nocamera', 'No camera found. Plug one in or pick another in Settings.');
    else setStatus('error', String((e as Error).message || e));
    return;
  }
  const track = stream.getVideoTracks()[0];
  const ts = track.getSettings();
  engine.setOptions({ aspect: (ts.width || 4) / (ts.height || 3) } as never);
  running = true;
  setStatus('running');
  loop(gen, track).catch((e) => setStatus('error', String(e)));
}

/** Reads frames straight from the camera track: keeps full speed even when no window is visible. */
async function loop(gen: number, track: MediaStreamTrack) {
  const MSTP = (window as unknown as { MediaStreamTrackProcessor?: new (o: { track: MediaStreamTrack; maxBufferSize?: number }) => { readable: ReadableStream<VideoFrame> } }).MediaStreamTrackProcessor;
  if (MSTP && !localStorage.getItem("hh-legacy-loop")) {
    const reader = new MSTP({ track, maxBufferSize: 1 }).readable.getReader();
    while (running && gen === generation) {
      const { value: frame, done } = await reader.read();
      if (done || !frame) break;
      try { detect(frame as unknown as HTMLVideoElement); } finally { frame.close(); }
    }
    reader.cancel().catch(() => {});
    return;
  }
  const v = document.createElement('video');
  v.muted = true;
  v.srcObject = new MediaStream([track]);
  await v.play();
  const step = () => {
    if (!running || gen !== generation) return;
    detect(v);
    v.requestVideoFrameCallback(step);
  };
  v.requestVideoFrameCallback(step);
}

let lastTs = 0;
function detect(src: HTMLVideoElement) {
  if (!tracker) return;
  let t = performance.now();
  if (t <= lastTs) t = lastTs + 0.01;
  lastTs = t;
  let hands: HandInput[] = [];
  try { hands = tracker.detect(src, t); } catch (e) { statusMsg = String(e); }
  const dt = t - lastFrameT;
  lastFrameT = t;
  if (dt > 0 && dt < 1000) fps = fps ? fps * 0.9 + (1000 / dt) * 0.1 : 1000 / dt;
  process(hands, t);
}

function stopCamera() {
  running = false;
  generation++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  engine?.reset();
  send(mapper?.reset() || []);
  api.release();
  cur.visible = false;
  lastHands = [];
  setStatus('paused');
}

function applySettings(next: Settings, first = false) {
  const prev = settings;
  settings = next;
  sounds.enabled = next.sounds;
  sounds.volume = next.volume;
  if (!engine) {
    engine = new GestureEngine({ ...defaultEngineOptions, ...(engineOptions(next, defaultEngineOptions as never) as object) });
    engine.screenAspect = screen.width / screen.height;
    mapper = new DesktopMapper(next);
  } else {
    engine.setOptions(engineOptions(next, defaultEngineOptions as never) as never);
    mapper.s = next;
  }
  const camChanged = prev && (prev.cameraId !== next.cameraId || prev.performance !== next.performance);
  if (!first && prev && prev.enabled !== next.enabled) sounds.play(next.enabled ? 'toggle-on' : 'toggle-off');
  if (next.enabled && (!running || camChanged)) {
    if (running) stopCamera();
    startCamera();
  } else if (!next.enabled && running) stopCamera();
  else if (!next.enabled) setStatus('paused');
}

addEventListener('resize', () => { if (engine) engine.screenAspect = innerWidth / innerHeight; });

api.onSettings((s) => applySettings(s));
api.getSettings().then((s) => applySettings(s, true));

// Test hook (read-only snapshot).
window.__hh = { get state() { return { status, fps, engine: engine?.state, cursor: { x: cur.x, y: cur.y } }; } };
