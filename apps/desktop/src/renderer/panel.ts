import '@fontsource-variable/unbounded';
import '@fontsource-variable/hanken-grotesk';
import './panel.css';
import type { DesktopApi } from '../preload/preload';
import type { FlickDir, Settings, Telemetry } from '../shared/types';
import { FLICK_PRESETS, SHORTCUTS, comboLabel, flickCombo } from '../shared/shortcuts';
import { MODES, applyMode } from '../shared/modes';
import { PeakCounter, calibrate, type CalibResult } from '../shared/calibrate';
import { advise, targets } from '../shared/practice';

declare global { interface Window { holohand: DesktopApi } }
const api = window.holohand;
// Dropping a file on the window must never navigate it away.
for (const ev of ['dragover', 'drop']) addEventListener(ev, (e) => e.preventDefault());
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

let settings: Settings;
let previewStream: MediaStream | null = null;
let previewCam = '\u0000';
let mainDisplay = 0;

// ---------- settings binding ----------
const get = (k: string): unknown => k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)?.[p], settings);
function patchFor(k: string, v: unknown): Partial<Settings> {
  const [a, b] = k.split('.');
  if (b) return { [a]: { ...(settings as unknown as Record<string, object>)[a], [b]: v } } as Partial<Settings>;
  return { [a]: v } as Partial<Settings>;
}
const set = async (k: string, v: unknown) => { settings = await api.setSettings(patchFor(k, v)); render(); };

function fmt(el: HTMLInputElement) {
  const v = Number(el.value), unit = el.dataset.unit;
  // Volume is stored 0..1, the click threshold 60..97: only scale fractions.
  if (unit === '%') return (Number(el.max) <= 1 ? Math.round(v * 100) : Math.round(v)) + '%';
  return unit ? `${v}${unit}` : String(v);
}
function paintRange(el: HTMLInputElement) {
  const min = Number(el.min), max = Number(el.max);
  el.style.setProperty('--p', ((Number(el.value) - min) / (max - min)) * 100 + '%');
  (el.nextElementSibling as HTMLOutputElement).textContent = fmt(el);
}

// Flick shortcut pickers.
for (const sel of document.querySelectorAll<HTMLSelectElement>('select.shortcut')) {
  sel.innerHTML = SHORTCUTS.map((s) => `<option value="${s.id}">${esc(s.label)}</option>`).join('');
}
$<HTMLSelectElement>('#flick-preset').insertAdjacentHTML('beforeend',
  Object.entries(FLICK_PRESETS).map(([id, p]) => `<option value="${id}">${esc(p.label)}</option>`).join(''));
$<HTMLSelectElement>('#flick-preset').addEventListener('change', async (e) => {
  const el = e.target as HTMLSelectElement, p = FLICK_PRESETS[el.value];
  el.value = '';
  if (p) { settings = await api.setSettings({ flicks: { ...p.map }, gestures: { ...settings.gestures, swipe: true } }); render(); }
});

for (const el of document.querySelectorAll<HTMLElement>('[data-k]')) {
  const k = el.dataset.k!;
  if (el instanceof HTMLInputElement && el.type === 'text') {
    el.addEventListener('input', () => set(k, el.value));
  } else if (el instanceof HTMLInputElement) {
    el.addEventListener('input', () => { paintRange(el); set(k, Number(el.value)); });
  } else if (el instanceof HTMLSelectElement) {
    el.addEventListener('change', () => set(k, k === 'displayId' || el.dataset.num ? Number(el.value) : el.value));
  } else if (el.classList.contains('switch')) {
    el.addEventListener('click', (e) => { e.preventDefault(); set(k, !get(k)); });
  }
}
$('#enabled').addEventListener('click', () => set('enabled', !settings.enabled));

// "Set up for…" modes: one click, then every setting stays editable.
$('#modes').innerHTML = Object.entries(MODES).map(([id, m]) => `<button type="button" class="mode" role="radio" data-mode="${id}">${esc(m.label)}</button>`).join('');
// Radio-group keyboard: arrows move between modes (and choose), as screen-reader users expect.
$('#modes').addEventListener('keydown', (e) => {
  const btns = [...document.querySelectorAll<HTMLElement>('[data-mode]')];
  const i = btns.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
  if (!d) return;
  e.preventDefault();
  const next = btns[(i + d + btns.length) % btns.length];
  next.focus();
  next.click();
});
$('#modes').addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
  const patch = b && applyMode(b.dataset.mode!);
  if (patch) { settings = await api.setSettings(patch); render(); }
});

function render() {
  for (const el of document.querySelectorAll<HTMLElement>('[data-k]')) {
    const v = get(el.dataset.k!);
    if (el instanceof HTMLInputElement && el.type === 'text') { if (document.activeElement !== el) el.value = String(v ?? ''); }
    else if (el instanceof HTMLInputElement) { if (document.activeElement !== el) el.value = String(v); paintRange(el); }
    else if (el instanceof HTMLSelectElement) {
      el.value = String(v);
      if (el.id === 'displays' && el.selectedIndex < 0) el.value = String(mainDisplay);
    }
    else el.setAttribute('aria-checked', String(!!v));
  }
  $('#enabled').setAttribute('aria-checked', String(settings.enabled));
  $('#power-sub').textContent = settings.enabled
    ? 'Your hand moves the cursor everywhere: any app, any site.'
    : 'Paused. Your mouse and keyboard work as usual.';
  for (const b of document.querySelectorAll<HTMLElement>('[data-mode]')) {
    const on = b.dataset.mode === settings.mode;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on || (!MODES[settings.mode] && b.dataset.mode === 'everyday') ? 0 : -1;
  }
  $('#mode-blurb').textContent = MODES[settings.mode]?.blurb || '';
  $('#mouth-row').hidden = settings.control !== 'head';
  $('#pointer-help').textContent = settings.pointer === 'direct'
    ? 'Your hand zone maps onto the whole screen: put your hand where you want the cursor'
    : 'Like a mouse: slow moves are precise, fast moves go far. Drop your hand and raise it again to reposition';
  for (const m of document.querySelectorAll<HTMLElement>('.meter em')) m.style.left = settings.pinchAt + '%';
  $('#cam').classList.toggle('off', !settings.enabled);
  for (const d of ['left', 'right', 'up', 'down'] as FlickDir[]) {
    const custom = settings.flicks[d] === 'custom';
    $<HTMLInputElement>(`input[data-k="flickCustom.${d}"]`).hidden = !custom;
    const c = flickCombo(settings.flicks, settings.flickCustom, d), out = $(`[data-combo="${d}"]`);
    out.classList.toggle('bad', custom && !c && !!settings.flickCustom[d]);
    out.textContent = c ? comboLabel(c) : custom ? (settings.flickCustom[d] ? 'Unknown key: use names like Ctrl, Shift, Alt, Win, A–Z, F1–F12' : 'Type the keys, joined with +') : 'Does nothing';
  }
  syncPreview();
}

// ---------- camera preview (the engine runs in the overlay; this is only the picture) ----------
async function syncPreview() {
  const want = settings.enabled && !document.hidden ? settings.cameraId : null;
  if (want === previewCam) return;
  previewCam = want ?? '\u0000';
  previewStream?.getTracks().forEach((t) => t.stop());
  previewStream = null;
  const v = $<HTMLVideoElement>('#video');
  if (want === null) { v.srcObject = null; return; }
  try {
    previewStream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: want ? { exact: want } : undefined, width: { ideal: 640 }, height: { ideal: 480 } } });
    v.srcObject = previewStream;
    await v.play().catch(() => {});
    listCameras();
  } catch { /* the overlay reports camera errors */ }
}
document.addEventListener('visibilitychange', () => settings && syncPreview());

async function listCameras() {
  const sel = $<HTMLSelectElement>('#cameras');
  const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  sel.innerHTML = '<option value="">Default camera</option>' + devs.map((d, i) => `<option value="${d.deviceId}">${esc(d.label || 'Camera ' + (i + 1))}</option>`).join('');
  sel.value = settings.cameraId;
}

// ---------- live telemetry ----------
const skel = $<HTMLCanvasElement>('#skel');
const sctx = skel.getContext('2d')!;
const EDGES = '0112233405566778599aabbc9ddeeffgdhhiijjk0h';
const PAIRS: [number, number][] = [];
for (let i = 0; i < EDGES.length; i += 2) PAIRS.push([parseInt(EDGES[i], 36), parseInt(EDGES[i + 1], 36)]);
const TIP_COLOR: Record<number, string> = { 8: '#8ff5e1', 12: '#ffc27a', 20: '#ff8fd8', 4: '#f2eff8' };
const LABEL: Record<string, string> = { grab: 'Scrolling', click: 'Click', 'right-click': 'Right click', drag: 'Dragging', zoom: 'Zoom', 'swipe-left': 'Flick ←', 'swipe-right': 'Flick →', 'swipe-up': 'Flick ↑', 'swipe-down': 'Flick ↓' };
const STATUS: Record<Telemetry['status'], string> = { loading: 'Starting', running: 'Tracking', paused: 'Paused', nocamera: 'No camera', denied: 'Camera blocked', error: 'Error' };
let lastGesture = '';

function drawSkeleton(t: Telemetry) {
  const r = skel.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  if (skel.width !== Math.round(r.width * dpr)) { skel.width = Math.round(r.width * dpr); skel.height = Math.round(r.height * dpr); }
  const W = skel.width, H = skel.height;
  sctx.clearRect(0, 0, W, H);
  // object-fit: cover mapping for a 4:3 camera image
  const ca = 4 / 3, ea = W / H;
  const sw = ea > ca ? W : H * ca, sh = ea > ca ? W / ca : H;
  const ox = (W - sw) / 2, oy = (H - sh) / 2;
  const P = (p: { x: number; y: number }) => [ox + p.x * sw, oy + p.y * sh];
  sctx.lineCap = 'round';
  for (const hand of t.landmarks) {
    sctx.strokeStyle = 'rgba(233,222,252,.75)';
    sctx.lineWidth = 2.2 * dpr;
    sctx.beginPath();
    for (const [a, b] of PAIRS) { const [x1, y1] = P(hand[a]); const [x2, y2] = P(hand[b]); sctx.moveTo(x1, y1); sctx.lineTo(x2, y2); }
    sctx.stroke();
    for (let i = 0; i < hand.length; i++) {
      const [x, y] = P(hand[i]);
      const c = TIP_COLOR[i];
      sctx.fillStyle = c || 'rgba(157,178,255,.9)';
      sctx.shadowColor = c || 'transparent';
      sctx.shadowBlur = c ? 12 * dpr : 0;
      sctx.beginPath();
      sctx.arc(x, y, (c ? 5 : 3) * dpr, 0, Math.PI * 2);
      sctx.fill();
    }
    sctx.shadowBlur = 0;
  }
}

// ---------- practice targets ----------
const ROUND = 8;
let practice: { pts: { x: number; y: number }[]; i: number; shownAt: number; times: number[]; misses: number } | null = null;
function showTarget() {
  if (!practice) return;
  const p = practice.pts[practice.i], tg = $('#target');
  tg.classList.remove('hit');
  tg.style.left = p.x * 100 + '%';
  tg.style.top = p.y * 100 + '%';
  tg.hidden = false;
  $('#practice-count').textContent = `Target ${practice.i + 1} of ${ROUND}`;
  practice.shownAt = performance.now();
}
function startPractice() {
  practice = { pts: targets(ROUND), i: 0, shownAt: 0, times: [], misses: 0 };
  $('#practice').hidden = false;
  $('#practice-result').hidden = true;
  showTarget();
}
function endPractice() {
  if (!practice) return;
  const a = advise({ hits: practice.times.length, misses: practice.misses, times: practice.times }, settings);
  $('#target').hidden = true;
  $('#practice-head').textContent = a.headline;
  $('#practice-tip').textContent = a.tip;
  const fix = $('#practice-fix');
  fix.hidden = !a.fix;
  if (a.fix) { fix.textContent = a.fix.label; fix.onclick = async () => { settings = await api.setSettings(a.fix!.patch as Partial<Settings>); render(); startPractice(); }; }
  $('#practice-result').hidden = false;
  $('#practice-count').textContent = 'Round done';
  practice = null;
}
$('#practice-open').addEventListener('click', startPractice);
$('#practice-again').addEventListener('click', startPractice);
$('#practice-close').addEventListener('click', () => { practice = null; $('#practice').hidden = true; });
$('#target').addEventListener('click', (e) => {
  e.stopPropagation();
  if (!practice) return;
  practice.times.push((performance.now() - practice.shownAt) / 1000);
  $('#target').classList.add('hit');

  if (++practice.i >= ROUND) setTimeout(endPractice, 200);
  else setTimeout(showTarget, 200);
});
$('#practice').addEventListener('click', (e) => {
  // A click on the background (not a button) is a miss.
  if (practice && (e.target as HTMLElement).id === 'practice') practice.misses++;
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#practice').hidden) { practice = null; $('#practice').hidden = true; } });

// ---------- pinch calibration ----------
let calib: { phase: 'relax' | 'pinch' | 'done'; t0: number; relaxed: number; peaks: PeakCounter | null; result: CalibResult | null } | null = null;
function calibStep(t: Telemetry) {
  if (!calib) return;
  const v = t.fingers[0] || 0, now = performance.now();
  $('#calib-fill').style.width = Math.min(100, v * 100) + '%';
  if (!t.hands) { $('#calib-steps').textContent = settings.enabled ? 'Show your hand to the camera…' : 'Turn hand control on first (the switch at the top).'; calib.t0 = now; return; }
  api.mute(3000);
  if (calib.phase === 'relax') {
    calib.relaxed = Math.max(calib.relaxed, v);
    const left = Math.max(0, 2500 - (now - calib.t0));
    $('#calib-steps').textContent = left ? `Measuring your relaxed hand… ${Math.ceil(left / 1000)}` : '';
    if (!left) {
      calib.phase = 'pinch';
      calib.t0 = now;
      calib.peaks = new PeakCounter(Math.max(0.35, calib.relaxed + 0.06));
      $('#calib-title').textContent = 'Now pinch, three times';
      $('#calib-text').textContent = 'Touch your index finger to your thumb the way you naturally would to click, then open again. Three times.';
    }
  } else if (calib.phase === 'pinch' && calib.peaks) {
    calib.peaks.push(v);
    const n = calib.peaks.peaks.length;
    $('#calib-steps').textContent = `Pinches: ${'●'.repeat(Math.min(3, n))}${'○'.repeat(Math.max(0, 3 - n))}`;
    if (n >= 3 || now - calib.t0 > 15000) {
      calib.phase = 'done';
      calib.result = calibrate(calib.relaxed, calib.peaks.peaks);
      api.mute(0);
      const r = calib.result;
      $('#calib-title').textContent = r ? `Clicks at ${r.pinchAt}%` : "Let's try that again";
      $('#calib-text').textContent = r
        ? `Your relaxed hand reads ${Math.round(calib.relaxed * 100)}% and your pinches ${r.peaks.map((p) => Math.round(p * 100) + '%').join(', ')}. A click now needs ${r.pinchAt}%: every pinch you made counts, and a resting hand stays well clear.`
        : 'Your pinches looked too close to your relaxed hand. Close the fingers fully against the thumb, and keep your palm toward the camera.';
      $('#calib-mark').style.left = (r ? r.pinchAt : settings.pinchAt) + '%';
      $('#calib-done').hidden = !r;
      $('#calib-done').textContent = r ? 'Use it' : '';
      $('#calib-cancel').textContent = r ? 'Keep my old setting' : 'Close';
      if (!r) { $('#calib-done').hidden = false; $('#calib-done').textContent = 'Try again'; }
    }
  }
}
function openCalib() {
  calib = { phase: 'relax', t0: performance.now(), relaxed: 0, peaks: null, result: null };
  $('#calib-title').textContent = 'Relax your hand';
  $('#calib-text').textContent = 'Raise your hand, palm toward the camera, and let it rest naturally for a moment. Clicks are paused while we measure.';
  $('#calib-mark').style.left = settings.pinchAt + '%';
  $('#calib-done').hidden = true;
  $('#calib-cancel').textContent = 'Cancel';
  $('#calib-steps').textContent = settings.enabled ? '' : 'Turn hand control on first.';
  $('#calib').hidden = false;
  api.mute(3000);
}
function closeCalib() { calib = null; $('#calib').hidden = true; api.mute(0); }
$('#calib-open').addEventListener('click', (e) => { e.preventDefault(); openCalib(); });
$('#calib-cancel').addEventListener('click', closeCalib);
$('#calib-done').addEventListener('click', async () => {
  const r = calib?.result;
  if (!r) { openCalib(); return; }
  closeCalib();
  await set('pinchAt', r.pinchAt);
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && calib) closeCalib(); });

api.onTelemetry((t) => {
  calibStep(t);
  const st = $('#status');
  st.dataset.state = t.status;
  const head = settings?.control === 'head';
  st.querySelector('span')!.textContent = t.status === 'running' ? (t.hands ? (head ? (t.pose === 'paused' ? 'Paused: close your eyes again to resume' : 'Face found') : 'Hand found') : head ? 'Face the camera' : 'Show your hand') : STATUS[t.status];
  // Hysteresis so the hint doesn't blink at the threshold.
  const dark = $('#dark');
  if (t.light !== undefined) dark.hidden = t.status !== 'running' ? true : dark.hidden ? t.light > 0.16 : t.light > 0.22;
  $('#fps').textContent = t.status === 'running' ? `${t.fps} fps · ${t.delegate || '…'}` : STATUS[t.status];
  const msg = $('#cam-msg');
  const showMsg = t.status !== 'running' && t.status !== 'paused' && !!t.message;
  msg.hidden = !showMsg;
  if (showMsg) msg.textContent = t.message!;
  const thr = settings ? settings.pinchAt / 100 : 0.85;
  for (const m of document.querySelectorAll<HTMLElement>('.meter')) {
    const v = t.fingers[Number(m.dataset.f)] || 0;
    (m.querySelector('b') as HTMLElement).style.width = Math.min(100, v * 100) + '%';
    m.classList.toggle('hit', v >= thr);
  }
  if (t.gesture && t.gesture !== lastGesture) {
    const f = $('#flash');
    f.textContent = LABEL[t.gesture] || t.gesture;
    f.classList.add('on');
    setTimeout(() => f.classList.remove('on'), 700);
  }
  lastGesture = t.gesture;
  drawSkeleton(t);
});

// ---------- first run ----------
type Pt = [number, number];
const BASE: Pt[] = [[50, 92], [36, 84], [26, 74], [19, 64], [14, 55], [38, 56], [35, 40], [33, 30], [32, 21], [50, 54], [50, 36], [50, 25], [50, 15], [61, 56], [63, 40], [64, 30], [65, 22], [71, 61], [75, 49], [77, 41], [79, 34]];
function handSvg(kind: 'point' | 'index' | 'middle' | 'pinky' | 'fist' | 'flick'): string {
  const p = BASE.map((q) => [...q] as Pt);
  const curl = (mcp: number) => { const [x, y] = p[mcp]; p[mcp + 1] = [x + 1, y - 7]; p[mcp + 2] = [x + 3, y - 2]; p[mcp + 3] = [x + 2, y + 3]; };
  const touch = (mcp: number, m: Pt) => {
    const [x, y] = p[mcp];
    for (let i = 1; i <= 3; i++) p[mcp + i] = [x + ((m[0] - x) * i) / 3, y + ((m[1] - y) * i) / 3 - (i === 2 ? 4 : 0)];
    p[3] = [(p[2][0] + m[0]) / 2 - 2, (p[2][1] + m[1]) / 2 + 2]; p[4] = m;
  };
  if (kind === 'point') { curl(9); curl(13); curl(17); }
  if (kind === 'fist') { curl(5); curl(9); curl(13); curl(17); p[3] = [30, 66]; p[4] = [40, 62]; }
  if (kind === 'index') touch(5, [24, 42]);
  if (kind === 'middle') touch(9, [33, 44]);
  if (kind === 'pinky') touch(17, [50, 62]);
  const hi: Record<string, number[]> = { index: [4, 8], middle: [4, 12], pinky: [4, 20], point: [8] };
  const col: Record<string, string> = { index: '#8ff5e1', middle: '#ffc27a', pinky: '#ff8fd8', point: '#8ff5e1', fist: '#9db2ff', flick: '#e59cff' };
  const lines = PAIRS.map(([a, b]) => `M${p[a][0]} ${p[a][1]}L${p[b][0]} ${p[b][1]}`).join('');
  const dots = (hi[kind] || []).map((i) => `<circle cx="${p[i][0]}" cy="${p[i][1]}" r="5" fill="${col[kind]}"/>`).join('');
  const extra = kind === 'flick' ? `<path d="M8 30h22M8 30l6-5M8 30l6 5" stroke="${col.flick}" stroke-width="4" fill="none" stroke-linecap="round"/>`
    : kind === 'fist' ? `<path d="M90 40v26M90 40l-5 6M90 40l5 6M90 66l-5-6M90 66l5-6" stroke="${col.open}" stroke-width="3.4" fill="none" stroke-linecap="round"/>` : '';
  return `<svg viewBox="0 0 100 100"><path d="${lines}" stroke="rgba(233,222,252,.8)" stroke-width="4.5" stroke-linecap="round" fill="none"/>${dots}${extra}</svg>`;
}
const kinds = ['point', 'index', 'middle', 'pinky', 'fist', 'flick'] as const;
document.querySelectorAll('.cheats i').forEach((el, i) => (el.innerHTML = handSvg(kinds[i])));

$('#welcome-go').addEventListener('click', async () => {
  $('#welcome').hidden = true;
  await set('onboarded', true);
});

// ---------- boot ----------
(async () => {
  settings = await api.getSettings();
  const info = await api.info();
  const displays = info.displays as { id: number; label: string; size: string }[];
  mainDisplay = displays.find((d) => d.label.includes('(main)'))?.id ?? 0;
  $<HTMLSelectElement>('#displays').innerHTML = displays.map((d) => `<option value="${d.id}">${esc(d.label)} · ${d.size}</option>`).join('');
  $('#ver').textContent = `v${info.version} · input: ${info.backend}`;
  if (info.platform === 'linux') $('#login-row').hidden = true;
  if (info.platform === 'darwin') $('#login-row b').textContent = 'Open at login';
  if (!settings.onboarded) $('#welcome').hidden = false;
  render();
  listCameras();
})();
api.onSettings((s) => { settings = s; render(); });
