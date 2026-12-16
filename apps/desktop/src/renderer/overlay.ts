/**
 * Engine host. Runs in the full-screen, click-through overlay window:
 * camera → MediaPipe HandLandmarker → GestureEngine (shared with the web library) → DesktopMapper → OS input.
 * Also draws the glowing halo that follows the real cursor.
 */
import { GestureEngine, defaultEngineOptions } from 'holohand/engine';
import { loadTracker, type Tracker } from 'holohand/tracker';
import type { HandInput } from 'holohand/types';
import { DesktopMapper, engineOptions, pinchClosure, type EngineEvent } from './mapper';
import { palmSample } from './hand-gestures';
import { filterHands } from './hands';
import { Sounds } from './sounds';
import { HeadMapper, type FaceInput } from './head';
import { loadFaceTracker, type FaceTracker } from './face-tracker';
import type { DesktopApi } from '../preload/preload';
import type { InputAction, PerfMode, Settings, Telemetry } from '../shared/types';
import { haloAlpha } from '../shared/halo';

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
let faceTracker: FaceTracker | null = null;
let head: HeadMapper;
const headMode = () => settings.control === 'head';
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
let retryTimer = 0;
let retryN = 0;
let lastBeat = 0;
let statusMsg = '';
const sounds = new Sounds();
/**
 * Where the real cursor is while no hand is up (polled): precise mode continues from there, and the glow waits on it.
 * null = the mouse is on another display.
 */
let realCursor: { x: number; y: number } | null = null;
setInterval(async () => {
  if (!settings?.enabled || cur.visible) return;
  try { realCursor = await api.cursor(); } catch { /* main busy */ }
}, 40);

// ---------- cursor halo ----------
const canvas = document.getElementById('halo') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const cur = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, vx: 0, vy: 0, t: 0, visible: false, alpha: 0, lastSent: { x: -1, y: -1 } };
/** Where the glow is drawn: the hand cursor while tracking, otherwise it glides after the real mouse. */
const glow = { x: 0.5, y: 0.5, placed: false };
const ripples: { x: number; y: number; t: number; color: string }[] = [];
const BRAND = '#8ff5e1';
const FINGER_COLOR: Record<string, string> = { index: BRAND, middle: '#ffc27a', pinky: '#ff8fd8' };

// The glow lives in a small canvas that follows the cursor (not a full-screen canvas): a few hundred KB instead of
// tens of MB of GPU memory on a 4K screen. It is never display:none while hand control is on (see shared/halo.ts).
const HALO = 160;
function resize() {
  const dpr = devicePixelRatio || 1;
  // Setting a canvas's size wipes it. The glow canvas is a fixed 160 px, so only a DPI change needs a new size:
  // wiping it on every window resize made the glow blink out until the next frame redrew it.
  if (canvas.width === Math.round(HALO * dpr) && canvas.style.width === HALO + 'px') return;
  canvas.width = Math.round(HALO * dpr);
  canvas.height = Math.round(HALO * dpr);
  canvas.style.width = canvas.style.height = HALO + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);
resize();
let haloIdle = true;

function drawHalo(now: number, dt: number) {
  const target = haloAlpha({ enabled: !!settings?.enabled, halo: !!settings?.halo, tracking: cur.visible, cursorOnScreen: !!realCursor });
  cur.alpha += (target - cur.alpha) * (1 - Math.exp(-dt / 70));
  if (cur.alpha < 0.02 && !ripples.length) {
    if (!haloIdle) { ctx.clearRect(0, 0, HALO, HALO); canvas.style.opacity = '0'; haloIdle = true; }
    return;
  }
  if (haloIdle) { canvas.style.opacity = '1'; haloIdle = false; }
  // Follow the hand cursor exactly; with no hand, glide after the real mouse (polled every 40 ms).
  if (cur.visible) { glow.x = cur.x; glow.y = cur.y; glow.placed = true; }
  else if (realCursor) {
    if (!glow.placed) { glow.x = realCursor.x; glow.y = realCursor.y; glow.placed = true; }
    const k = 1 - Math.exp(-dt / 25);
    glow.x += (realCursor.x - glow.x) * k;
    glow.y += (realCursor.y - glow.y) * k;
  }
  const W = innerWidth, H = innerHeight;
  // Canvas is centred on the cursor; everything below is drawn relative to that centre.
  const cx = glow.x * W, cy = glow.y * H;
  canvas.style.left = Math.round(cx - HALO / 2) + 'px';
  canvas.style.top = Math.round(cy - HALO / 2) + 'px';
  ctx.clearRect(0, 0, HALO, HALO);
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i], k = (now - r.t) / 450;
    if (k >= 1) { ripples.splice(i, 1); continue; }
    ctx.beginPath();
    ctx.arc(r.x * W - cx + HALO / 2, r.y * H - cy + HALO / 2, 16 + k * 40, 0, Math.PI * 2);
    ctx.strokeStyle = r.color;
    ctx.shadowColor = r.color;
    ctx.shadowBlur = 16;
    ctx.globalAlpha = (1 - k) * 0.95;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
  if (cur.alpha < 0.02) { ctx.globalAlpha = 1; return; }
  const tracking = cur.visible;
  const s = engine?.state as unknown as { pinch: number; fingers?: number[]; scrolling: boolean; dragging: boolean; pose: string };
  const fingers = tracking ? s?.fingers || [s?.pinch || 0, 0, 0, 0] : [0, 0, 0, 0];
  const x = HALO / 2, y = HALO / 2;
  const thr = (engine?.state as unknown as { threshold?: number })?.threshold ?? (settings?.pinchAt ?? 85) / 100;
  // Strongest finger decides colour + progress ring.
  const names = ['index', 'middle', 'ring', 'pinky'];
  let fi = 0;
  for (const i of [1, 3]) if (fingers[i] > fingers[fi]) fi = i;
  const prog = Math.min(1, fingers[fi] / thr);
  const col = prog > 0.3 ? FINGER_COLOR[names[fi]] || BRAND : BRAND;
  // Outer ring shrinks as the pinch closes.
  const R = s?.dragging && tracking ? 17 : 24 - prog * 8;
  ctx.globalAlpha = cur.alpha;
  // A soft dark rim first, so the glow reads on white pages as well as dark ones.
  ctx.beginPath();
  ctx.arc(x, y, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(10,8,18,.6)';
  ctx.lineWidth = 5.5;
  ctx.stroke();
  // The glowing ring: two passes of shadow make the bloom.
  ctx.shadowColor = col;
  for (const blur of [18, 6]) {
    ctx.shadowBlur = blur;
    ctx.beginPath();
    ctx.arc(x, y, R, 0, Math.PI * 2);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
  // Dashed outer ring, slowly turning while a hand drives it (still when reduced motion is asked for).
  const spin = !tracking || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : (now / 6000) * Math.PI * 2;
  ctx.shadowBlur = 8;
  ctx.setLineDash([5, 7]);
  ctx.lineDashOffset = -spin * 10;
  ctx.globalAlpha = cur.alpha * 0.55;
  ctx.beginPath();
  ctx.arc(x, y, R + 7, 0, Math.PI * 2);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = cur.alpha;
  // Centre dot.
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(x, y, tracking ? 2.6 : 2, 0, Math.PI * 2);
  ctx.fillStyle = col;
  ctx.fill();
  if (tracking && prog > 0.05) {
    ctx.shadowColor = col;
    ctx.beginPath();
    ctx.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
    ctx.strokeStyle = '#ffffff';
    ctx.shadowBlur = 14;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  // Dwell click: a second ring fills while the cursor holds still.
  const dw = tracking ? mapper?.dwell.progress || 0 : 0;
  if (dw > 0.08) {
    ctx.beginPath();
    ctx.arc(x, y, R + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * dw);
    ctx.strokeStyle = '#e59cff';
    ctx.shadowColor = '#e59cff';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  if (tracking && (mapper?.fist.active || mapper?.fist.gliding)) {
    ctx.fillStyle = col;
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x - 6, y + d * (R + 8));
      ctx.lineTo(x + 6, y + d * (R + 8));
      ctx.lineTo(x, y + d * (R + 15));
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
    // ~30 ms time constant: hides the camera's 30 fps stepping. The pointer is already filtered, so more here is only lag.
    const k = 1 - Math.exp(-dt / 30);
    // Lead the target by up to 40 ms along its velocity (not while pinching, so clicks land where aimed).
    const st = engine?.state as unknown as { pinching?: boolean; scrolling?: boolean } | undefined;
    // Never while the pointer is frozen for a click, damped near a pinch, or the hand is nearly still: lead there only adds wobble.
    const calm = !mapper || mapper.pointer.frozen || mapper.pointer.speed < 0.25 || (engine?.state.pinch ?? 0) > 0.45;
    const lead = st?.pinching || mapper?.fist.active || calm ? 0 : Math.min(16, Math.max(0, now - cur.t));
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
  drawHalo(now, dt);
}
requestAnimationFrame(animate);

// ---------- pipeline ----------
function cue(name: string) {
  if (name === 'grab') sounds.play('grab');
  if (name === 'pause' || name === 'resume') { gestureLabel = name === 'pause' ? 'paused' : 'resumed'; gestureUntil = performance.now() + 1500; }
  if (['click', 'right-click', 'drag', 'zoom'].includes(name) || name.startsWith('swipe-')) {
    gestureLabel = name;
    gestureUntil = performance.now() + 900;
    sounds.play(name);
    const color = name === 'right-click' ? FINGER_COLOR.middle : name === 'zoom' ? FINGER_COLOR.pinky : FINGER_COLOR.index;
    if (name !== 'zoom') ripples.push({ x: cur.tx, y: cur.ty, t: performance.now(), color });
  }
}

/** Hands the tracker must look for. One is cheapest, but a chosen hand needs two, or the other hand can hog it. */
const trackHands = (s: Settings) => (s.hand === 'auto' ? CAPTURE[s.performance].hands : 2);

function process(hands: HandInput[], t: number) {
  hands = filterHands(hands, settings.hand);
  if (hands.length > 1) hands = [hands.reduce((a, b) => ((b.score ?? 0) > (a.score ?? 0) ? b : a))];
  lastHands = hands;
  const events = engine.update(hands, t) as unknown as EngineEvent[];
  const palm = hands.length ? palmSample(hands[0].landmarks, t, engine.o.aspect) : null;
  const st = engine.state as unknown as { fingers?: number[]; pinch?: number };
  // Pinch closure of the fingers that can click (index, middle, pinky). The ring finger curls on its own in a relaxed
  // hand and owns no gesture: counting it would slow or freeze the cursor for nothing.
  const closure = st.fingers ? pinchClosure(st.fingers, settings.gestures) : st.pinch || 0;
  // Precise (mouse-like) mode carries on from wherever the real cursor is: the user may have used the mouse meanwhile.
  if (realCursor && events.some((e) => e.type === 'handfound')) {
    mapper.syncCursor(realCursor.x, realCursor.y);
    cur.x = cur.tx = realCursor.x; cur.y = cur.ty = realCursor.y; cur.vx = cur.vy = 0;
  }
  const thr = (engine.state as unknown as { threshold?: number }).threshold ?? settings.pinchAt / 100;
  const { actions, cues } = mapper.map(events, t, palm, engine.state.pose === 'fist', closure, thr);
  for (const e of events) {
    if (e.type === 'handfound') cur.visible = true;
    if (e.type === 'handlost') cur.visible = false;
  }
  if (engine.state.hands > 0) cur.visible = true;
  if (t - lastBeat > 400) { lastBeat = t; api.alive(); }
  send(actions);
  for (const c of cues) cue(c);
  if (t - lastTelemetry > 45) {
    lastTelemetry = t;
    telemetry();
  }
}

/** Hands-free: the face drives the cursor (see head.ts). */
let faceSeen = false;
function processHead(face: FaceInput | null, t: number) {
  lastHands = [];
  if (face && !faceSeen && realCursor) { head.syncCursor(realCursor.x, realCursor.y); cur.x = cur.tx = realCursor.x; cur.y = cur.ty = realCursor.y; cur.vx = cur.vy = 0; }
  faceSeen = !!face;
  cur.visible = !!face && !head.paused;
  const { actions, cues } = head.map(face, t, engine.o.aspect);
  if (t - lastBeat > 400) { lastBeat = t; api.alive(); }
  send(actions);
  for (const c of cues) cue(c);
  if (t - lastTelemetry > 45) { lastTelemetry = t; telemetry(face ? 1 : 0, face ? (head.paused ? 'paused' : 'head') : 'none', face?.blend.jawOpen ?? 0); }
}

function telemetry(faceCount?: number, facePose?: string, jaw?: number) {
  const s = engine?.state as unknown as Record<string, unknown> | undefined;
  const fingers = jaw !== undefined ? [jaw, 0, 0, 0] : (s?.fingers as number[]) || [Number(s?.pinch || 0), 0, 0, 0];
  api.telemetry({
    fps: Math.round(fps),
    delegate: tracker?.delegate || '',
    hands: faceCount ?? Number(s?.hands || 0),
    pose: facePose ?? String(s?.pose || 'none'),
    gesture: performance.now() < gestureUntil ? gestureLabel : '',
    fingers,
    x: cur.x,
    y: cur.y,
    landmarks: lastHands.map((h) => h.landmarks.map((p) => ({ x: p.x, y: p.y }))),
    status,
    message: statusMsg,
    light,
  });
}

function setStatus(s: Telemetry['status'], msg = '') {
  status = s;
  statusMsg = msg;
  telemetry();
}

/** Try the camera again later: 1 s, 2 s, 4 s … up to 30 s. A plugged-in camera or waking up retries at once. */
function retryCamera() {
  clearTimeout(retryTimer);
  if (!settings.enabled) return;
  const delay = Math.min(30_000, 1000 * 2 ** retryN++);
  retryTimer = window.setTimeout(() => { if (settings.enabled && !running) startCamera(); }, delay);
}

/** The stream died under us (unplugged, another app grabbed it, sleep): stop cleanly and keep trying. */
function cameraLost(msg: string) {
  if (!running) return;
  running = false;
  generation++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  engine?.reset();
  send(mapper?.reset() || []);
  api.release();
  cur.visible = false;
  lastHands = [];
  setStatus('nocamera', msg);
  retryCamera();
}

navigator.mediaDevices.addEventListener('devicechange', () => {
  if (settings?.enabled && !running) { retryN = 0; clearTimeout(retryTimer); startCamera(); }
});
api.onCameraRestart(() => {
  if (!settings?.enabled) return;
  retryN = 0;
  clearTimeout(retryTimer);
  if (running) stopCamera(true);
  startCamera();
});

async function startCamera() {
  clearTimeout(retryTimer);
  const gen = ++generation;
  const cap = CAPTURE[settings.performance];
  setStatus('loading', 'Waking up hand tracking…');
  try {
    const want = trackHands(settings);
    const assetsBase = new URL('./mediapipe/', location.href).href;
    if (headMode()) {
      if (!faceTracker) {
        const info = await api.info();
        faceTracker = await loadFaceTracker(assetsBase, info.delegate || undefined);
      }
    } else if (!tracker || trackerHands !== want) {
      tracker?.close();
      const info = await api.info();
      tracker = await loadTracker({ assetsBase, numHands: want, delegate: info.delegate || undefined });
      trackerHands = want;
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
    if (gen !== generation) return;
    const name = (e as Error).name;
    if (name === 'NotAllowedError') setStatus('denied', 'Camera blocked. On Windows: Settings → Privacy & security → Camera → allow desktop apps.');
    else if (name === 'NotFoundError' || name === 'OverconstrainedError') { setStatus('nocamera', 'No camera found. Plug one in or pick another in Settings. Trying again…'); retryCamera(); }
    else if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') { setStatus('nocamera', 'The camera is in use by another app (Zoom, Teams, Camera…). Close it and HoloHand picks it up again.'); retryCamera(); }
    else { setStatus('error', 'The camera could not start. Trying again…'); console.error(e); retryCamera(); }
    return;
  }
  const track = stream.getVideoTracks()[0];
  track.addEventListener('ended', () => { if (gen === generation) cameraLost('Camera disconnected. Reconnecting…'); });
  retryN = 0;
  const ts = track.getSettings();
  engine.setOptions({ aspect: (ts.width || 4) / (ts.height || 3) } as never);
  running = true;
  setStatus('running');
  loop(gen, track)
    .then(() => { if (gen === generation && running) cameraLost('Camera stopped sending pictures. Reconnecting…'); })
    .catch((e) => { console.error(e); if (gen === generation) cameraLost('Camera stopped. Reconnecting…'); });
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

// Picture brightness, sampled on a tiny canvas every 2 s: hand tracking fails quietly in the dark, so say so.
const lumaCanvas = new OffscreenCanvas(16, 12);
const lumaCtx = lumaCanvas.getContext('2d', { willReadFrequently: true });
let light: number | undefined;
let lastLuma = 0;
function sampleLight(src: CanvasImageSource, t: number) {
  if (!lumaCtx || t - lastLuma < 2000) return;
  lastLuma = t;
  try {
    lumaCtx.drawImage(src, 0, 0, 16, 12);
    const d = lumaCtx.getImageData(0, 0, 16, 12).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    light = sum / (d.length / 4) / 255;
  } catch { /* frame not drawable */ }
}

let lastTs = 0;
function detect(src: HTMLVideoElement) {
  const useHead = headMode();
  if (useHead ? !faceTracker : !tracker) return;
  let t = performance.now();
  sampleLight(src as unknown as CanvasImageSource, t);
  if (t <= lastTs) t = lastTs + 0.01;
  lastTs = t;
  if (useHead) {
    let face: FaceInput | null = null;
    try { face = faceTracker!.detect(src, t); } catch (e) { statusMsg = String(e); }
    const dt = t - lastFrameT;
    lastFrameT = t;
    if (dt > 0 && dt < 1000) fps = fps ? fps * 0.9 + (1000 / dt) * 0.1 : 1000 / dt;
    processHead(face, t);
    return;
  }
  let hands: HandInput[] = [];
  try { hands = tracker!.detect(src, t); } catch (e) { statusMsg = String(e); }
  const dt = t - lastFrameT;
  lastFrameT = t;
  if (dt > 0 && dt < 1000) fps = fps ? fps * 0.9 + (1000 / dt) * 0.1 : 1000 / dt;
  process(hands, t);
}

function stopCamera(restarting = false) {
  clearTimeout(retryTimer);
  running = false;
  generation++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  engine?.reset();
  send(mapper?.reset() || []);
  head?.reset();
  faceSeen = false;
  api.release();
  cur.visible = false;
  lastHands = [];
  if (!restarting) setStatus('paused');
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
    head = new HeadMapper(next);
    head.screenAspect = screen.width / screen.height;
    mapper.screenAspect = engine.screenAspect;
  } else {
    engine.setOptions(engineOptions(next, defaultEngineOptions as never) as never);
    mapper.s = next;
    head.s = next;
  }
  const camChanged = prev && (prev.cameraId !== next.cameraId || prev.performance !== next.performance || trackHands(prev) !== trackHands(next) || prev.control !== next.control);
  if (!first && prev && prev.enabled !== next.enabled) sounds.play(next.enabled ? 'toggle-on' : 'toggle-off');
  if (next.enabled && (!running || camChanged)) {
    if (running) stopCamera(true);
    startCamera();
  } else if (!next.enabled && running) stopCamera();
  else if (!next.enabled) setStatus('paused');
}

addEventListener('resize', () => { if (engine) engine.screenAspect = mapper.screenAspect = head.screenAspect = innerWidth / innerHeight; });

api.onSettings((s) => applySettings(s));
api.getSettings().then((s) => applySettings(s, true));

// Test hook (read-only snapshot).
window.__hh = { get state() { return { status, fps, engine: engine?.state, cursor: { x: cur.x, y: cur.y }, glow: { x: glow.x, y: glow.y, alpha: cur.alpha, tracking: cur.visible } }; } };
