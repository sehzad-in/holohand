import '@fontsource-variable/unbounded';
import '@fontsource-variable/hanken-grotesk';
import './style.css';
import HoloHand from 'holohand';
import { attachSounds, type SoundPlayer } from 'holohand/sounds';

// Exposed for console tinkering and tests, same as the script-tag build.
(window as unknown as { HoloHand: typeof HoloHand }).HoloHand = HoloHand;
import { Stage } from './stage';
import { initDeck } from './deck';
import { initFeed } from './feed';
import { startRecording, download, type Recording } from './recorder';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const params = new URLSearchParams(location.search);
// ?media hides frame-rate readouts in promo captures recorded on a software-rendered headless browser.
const MEDIA = params.has('media');
const stage = new Stage($<HTMLCanvasElement>('#stage'));
const scenes = [...document.querySelectorAll<HTMLElement>('.scene')];
const tabs = [...document.querySelectorAll<HTMLButtonElement>('.scenes button')];
let current = -1;
let handVisible = false;

initDeck($('.deck'));
initFeed($('#feed'));

function setScene(i: number) {
  i = (i + scenes.length) % scenes.length;
  if (i === current) return;
  const dir = i > current ? 1 : -1;
  scenes.forEach((s, k) => {
    s.classList.toggle('on', k === i);
    s.classList.toggle('left', k !== i && (k < i) === dir > 0);
  });
  tabs.forEach((t, k) => t.setAttribute('aria-current', String(k === i)));
  stage.showCore(i === 1);
  current = i;
  (window as unknown as { __scene: number }).__scene = i;
}
setScene(Number(params.get('scene') || 0));
tabs.forEach((t, k) => t.addEventListener('click', () => setScene(k)));
// Swipes arrive as ArrowLeft / ArrowRight key presses (HoloHand's swipeKeys), so keyboard and hands share one path.
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.key === 'ArrowRight') setScene(current + 1);
  else if (e.key === 'ArrowLeft') setScene(current - 1);
  else if (['1', '2', '3'].includes(e.key)) setScene(Number(e.key) - 1);
});

// Click test.
let count = 0;
const counter = $('#counter'), countEl = $('#count');
counter.setAttribute('aria-label', 'Click test: 0 clicks');
counter.addEventListener('click', () => {
  countEl.textContent = String(++count);
  counter.setAttribute('aria-label', `Click test: ${count} clicks`);
  counter.classList.remove('pop');
  void counter.offsetWidth;
  counter.classList.add('pop');
});

// Core: drag to spin, wheel or two hands to scale and rotate.
const core = stage.coreTarget;
const coreScene = $('.scene.core');
let spin: { x: number; y: number } | null = null;
coreScene.addEventListener('pointerdown', (e) => (spin = { x: e.clientX, y: e.clientY }));
addEventListener('pointermove', (e) => {
  if (!spin || !e.buttons || current !== 1) return;
  core.rotY += (e.clientX - spin.x) * 0.01;
  core.rotX = Math.max(-1.2, Math.min(1.2, core.rotX + (e.clientY - spin.y) * 0.01));
  spin = { x: e.clientX, y: e.clientY };
});
addEventListener('pointerup', () => (spin = null));
coreScene.addEventListener('wheel', (e) => {
  e.preventDefault();
  core.scale = Math.max(0.4, Math.min(2.6, core.scale * Math.exp(-e.deltaY / 500)));
}, { passive: false });
let base = { scale: 1, rot: 0 };
HoloHand.on('twohandstart', () => (base = { scale: core.scale, rot: core.rotY }));
HoloHand.on('twohand', (d) => {
  if (current !== 1) return;
  core.scale = Math.max(0.4, Math.min(2.6, base.scale * (d.scale as number)));
  core.rotY = base.rot - (d.rotation as number);
  cScale.textContent = `${core.scale.toFixed(2)}×`;
  cRot.textContent = `${Math.round((-(d.rotation as number) * 180) / Math.PI)}°`;
});
// One hand: thumb + pinky, raise to zoom in, lower to zoom out.
HoloHand.on('zoomstart', () => (base = { scale: core.scale, rot: core.rotY }));
HoloHand.on('zoom', (d) => {
  if (current !== 1) return;
  core.scale = Math.max(0.4, Math.min(2.6, base.scale * (d.scale as number)));
  cScale.textContent = `${core.scale.toFixed(2)}×`;
});
const cScale = $('#c-scale'), cRot = $('#c-rot');
coreScene.addEventListener('wheel', () => (cScale.textContent = `${core.scale.toFixed(2)}×`));

// Telemetry + particles follow the hand.
const tPose = $('#t-pose'), tArc = document.getElementById('t-arc')!, tPinchV = $('#t-pinch-v'), tFps = $('#t-fps'), tHands = $('#t-hands');
const legend = [...document.querySelectorAll<HTMLElement>('.legend span')];
const LIT: Record<string, number> = { pinch: 0, drag: 1, scroll: 2, swipe: 3, twohand: 4, zoom: 4, rightclick: 5 };
let litTimer = 0;
function light(i: number) {
  legend.forEach((l, k) => l.classList.toggle('lit', k === i));
  clearTimeout(litTimer);
  litTimer = window.setTimeout(() => legend.forEach((l) => l.classList.remove('lit')), 900);
}
HoloHand.on('move', (d) => {
  handVisible = true;
  stage.setHand(d.clientX as number, d.clientY as number, (d.pinch as number) || 0);
  tPose.textContent = String(d.pose);
  setPinch((d.pinch as number) || 0);
  foil(d.clientX as number, d.clientY as number);
});
HoloHand.on('handlost', () => { handVisible = false; stage.setHand(null, null); tPose.textContent = 'no hand'; });
for (const k of Object.keys(LIT)) HoloHand.on(k, () => light(LIT[k]));
HoloHand.on('pinchstart', (d) => light(d.finger === 'middle' ? 5 : d.finger === 'pinky' ? 4 : 0));
const STATUS: Record<string, string> = { idle: 'Off', explainer: 'Waiting for you', loading: 'Starting…', fallback: 'Mouse mode', paused: 'Paused', stopped: 'Off', error: 'Unavailable' };
setInterval(() => {
  const s = HoloHand.getState() as { status: string; fps?: number; hands?: number; delegate?: string };
  tFps.textContent = s.status !== 'running' ? (STATUS[s.status] ?? s.status) : MEDIA ? 'live, on-device' : `${s.fps} fps on ${s.delegate}`;
  tHands.textContent = String(s.hands ?? 0);
}, 500);
addEventListener('pointermove', (e) => { if (!handVisible && e.isTrusted) { stage.setHand(e.clientX, e.clientY, e.buttons ? 1 : 0); foil(e.clientX, e.clientY); } });
function setPinch(p: number) {
  tArc.style.strokeDashoffset = String(100 - p * 100);
  tArc.style.opacity = p > 0.01 ? '1' : '0';
  tPinchV.textContent = `${Math.round(p * 100)}%`;
}
// The foil edges on every glass panel shift with the hand, like a hologram catching light.
const root = document.documentElement.style;
function foil(x: number, y: number) {
  root.setProperty('--hx', (x / innerWidth).toFixed(3));
  root.setProperty('--hy', (y / innerHeight).toFixed(3));
}

// Camera preview toggle.
let preview = true;
$('#toggle-preview').addEventListener('click', (e) => {
  preview = !preview;
  HoloHand.setOptions({ preview: preview ? 'bottom-right' : false });
  document.querySelector('holohand-overlay')?.shadowRoot?.querySelector('.pv')?.classList.toggle('hide', !preview);
  (e.currentTarget as HTMLElement).textContent = preview ? 'Hide camera preview' : 'Show camera preview';
});

// Settings: gesture sound effects (on by default here; the library itself ships silent).
const SKEY = 'holohand:sound';
const saved = (() => { try { return JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch { return {}; } })() as { on?: boolean; volume?: number };
let soundOn = params.has('mute') ? false : saved.on ?? false;
let volume = saved.volume ?? 0.6;
let sfx: SoundPlayer | null = null;
const sfxOn = $<HTMLInputElement>('#sfx-on'), sfxVol = $<HTMLInputElement>('#sfx-vol');
const setBtn = $('#settings'), setPanel = $('#settings-panel');
sfxOn.checked = soundOn;
sfxVol.value = String(Math.round(volume * 100));
sfxVol.disabled = !soundOn;
const save = () => localStorage.setItem(SKEY, JSON.stringify({ on: soundOn, volume }));
const ensureSound = () => {
  if (!sfx) sfx = attachSounds(HoloHand, { volume, muted: !soundOn });
  (window as unknown as { __sfx: SoundPlayer }).__sfx = sfx;
  return sfx;
};
sfxOn.addEventListener('change', () => {
  soundOn = sfxOn.checked;
  sfxVol.disabled = !soundOn;
  ensureSound().setMuted(!soundOn);
  if (soundOn) sfx!.play('found');
  save();
});
sfxVol.addEventListener('input', () => { volume = +sfxVol.value / 100; ensureSound().setVolume(volume); save(); });
sfxVol.addEventListener('change', () => soundOn && sfx?.play('click'));
$('#sfx-test').addEventListener('click', () => {
  const s = ensureSound();
  if (!soundOn) { sfxOn.checked = true; sfxOn.dispatchEvent(new Event('change')); return; }
  (['press', 'click', 'grab', 'release', 'swipe', 'stretch'] as const).forEach((n, i) => setTimeout(() => s.play(n, { direction: 'right' }), i * 420));
});
// Sensitivity: one knob for pinch threshold, reach and flick speed (library option engine.sensitivity).
const sens = $<HTMLInputElement>('#sens'), sensV = $('#sens-v');
const SENS_KEY = 'holohand:tuning';
const tuning = (() => { try { return JSON.parse(localStorage.getItem(SENS_KEY) || '{}'); } catch { return {}; } })() as { sensitivity?: number; lite?: boolean; debug?: boolean };
const saveTuning = () => localStorage.setItem(SENS_KEY, JSON.stringify(tuning));
const sensitivity = () => (tuning.sensitivity ?? 50) / 100;
sens.value = sensV.textContent = String(Math.round(sensitivity() * 100));
sens.addEventListener('input', () => {
  sensV.textContent = sens.value;
  tuning.sensitivity = +sens.value;
  HoloHand.setOptions({ engine: { sensitivity: sensitivity() } });
  saveTuning();
});
// Light graphics: a lower-resolution stage so the GPU has room for hand tracking.
const liteBox = $<HTMLInputElement>('#lite');
const setLite = (on: boolean) => { liteBox.checked = on; stage.setQuality(on ? 0.55 : 1); document.body.classList.toggle('lite', on); };
setLite(!!tuning.lite);
liteBox.addEventListener('change', () => { tuning.lite = liteBox.checked; setLite(liteBox.checked); saveTuning(); });
let slowFor = 0;
setInterval(() => {
  const st = HoloHand.getState() as { status: string; fps?: number };
  if (st.status !== 'running' || tuning.lite !== undefined || liteBox.checked) return;
  slowFor = (st.fps ?? 60) < 22 ? slowFor + 1 : 0;
  if (slowFor >= 6) setLite(true); // ~3 s below 22 fps: step the graphics down once (the switch stays yours)
}, 500);
// Tuning panel: live per-finger closure against the threshold, so feedback can be precise.
const dbg = $('#tuning'), dbgBox = $<HTMLInputElement>('#dbg-on');
const showDbg = (on: boolean) => { dbg.hidden = !on; dbgBox.checked = on; };
showDbg(!!tuning.debug || params.has('debug'));
dbgBox.addEventListener('change', () => { tuning.debug = dbgBox.checked; showDbg(dbgBox.checked); saveTuning(); });
const bars = ['i', 'm', 'p'].map((k) => [$('#dbg-' + k), $('#dbg-' + k + 'v')] as const);
const dbgPose = $('#dbg-pose'), dbgLast = $('#dbg-last'), dbgFps = $('#dbg-fps');
HoloHand.on('*', (d) => {
  if (dbg.hidden) return;
  const t = d.type as string;
  if (t === 'move' || t === 'frame') {
    if (t === 'frame') return;
    const st = HoloHand.getState() as { fingers?: number[]; threshold?: number; finger?: string | null; pose?: string; fps?: number; delegate?: string; performance?: string };
    const f = st.fingers || [0, 0, 0, 0];
    const thr = st.threshold ?? 0.85;
    [f[0], f[1], f[3]].forEach((v, i) => {
      const [bar, out] = bars[i];
      bar.style.width = `${Math.round(v * 100)}%`;
      bar.classList.toggle('on', v >= thr);
      (bar.nextElementSibling as HTMLElement).style.left = `${thr * 100}%`;
      out.textContent = String(Math.round(v * 100));
    });
    dbgPose.textContent = String(st.pose ?? '–');
    dbgFps.textContent = `${st.fps ?? 0} fps · ${st.delegate ?? ''} · ${st.performance ?? ''}`;
  } else if (!['drag', 'scroll', 'twohand', 'zoom', 'pose', 'status'].includes(t)) {
    dbgLast.textContent = t + (d.finger ? ` (${d.finger})` : d.direction ? ` ${d.direction}` : '');
  }
});

const openSettings = (open: boolean) => { setPanel.hidden = !open; setBtn.setAttribute('aria-expanded', String(open)); };
setBtn.addEventListener('click', () => openSettings(setPanel.hidden));
addEventListener('pointerdown', (e) => { if (!setPanel.hidden && !(e.target as Element).closest('.settings')) openSettings(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !setPanel.hidden) { openSettings(false); setBtn.focus(); } });
// Mouse mode has no gestures, so give the counter its click.
$('#counter').addEventListener('click', () => soundOn && sfx?.play('click'));

// Intro: one button to start. Returning visitors who already granted the camera go straight in.
const intro = $('#intro');
stage.showCore(true);
const behindIntro = () => document.querySelectorAll<HTMLElement>('#world, .scenes, .legend, .actions');
behindIntro().forEach((el) => { if (document.body.classList.contains('intro-on')) el.inert = true; });
const hideIntro = () => { behindIntro().forEach((el) => (el.inert = false)); intro.classList.add('gone'); document.body.classList.remove('intro-on'); stage.showCore(current === 1); };
const engine = params.get('delegate') === 'CPU' ? { delegate: 'CPU' as const } : {};
async function startHands() {
  hideIntro();
  ensureSound();
  await HoloHand.start({ assetsBase: import.meta.env.BASE_URL + 'mediapipe/', color: '#8ff5e1', explainer: false, performance: (params.get('perf') as 'low') || 'auto', ...engine, engine: { sensitivity: sensitivity() } });
}
$('#start').addEventListener('click', startHands);
$('#mouse').addEventListener('click', () => { hideIntro(); ensureSound(); });
// A way back to hands from mouse mode: Alt+H (Option+H on Mac), or the header button.
// (Once started, the library owns Alt+H itself.)
const handsOn = () => (['idle', 'stopped'].includes(HoloHand.getState().status as string) ? startHands() : HoloHand.toggle());
addEventListener('keydown', (e) => { if (e.altKey && e.code === 'KeyH' && ['idle', 'stopped'].includes(HoloHand.getState().status as string)) { e.preventDefault(); startHands(); } });
$('#hands-on').addEventListener('click', handsOn);
setInterval(() => { $('#hands-on').hidden = document.body.classList.contains('intro-on') || ['running', 'loading', 'explainer'].includes(HoloHand.getState().status as string); }, 500);
if (params.has('autostart')) startHands();
else navigator.permissions?.query({ name: 'camera' as PermissionName }).then((p) => { if (p.state === 'granted') startHands(); }).catch(() => {});

// Record clip.
const recBtn = $<HTMLButtonElement>('#record'), recHud = $('#rec-hud');
// Phones have no screen capture, so Record would only grab the backdrop: hide it there.
if (!navigator.mediaDevices?.getDisplayMedia && params.get('record') !== 'canvas') recBtn.hidden = true;
let rec: Recording | null = null, recTimer = 0;
recBtn.addEventListener('click', async () => {
  if (!rec) {
    recBtn.setAttribute('aria-pressed', 'true');
    recHud.hidden = false;
    try {
      rec = await startRecording(stage.canvas, { badge: $<HTMLInputElement>('#rec-badge').checked, cam: $<HTMLInputElement>('#rec-cam').checked, maxSeconds: 30, source: params.get('record') === 'canvas' ? 'canvas' : 'tab', audio: soundOn && sfx ? sfx.stream() : null });
    } catch {
      // Share picker cancelled: reset the button, record nothing.
      recBtn.setAttribute('aria-pressed', 'false');
      recHud.hidden = true;
      return;
    }
    const t0 = performance.now();
    const lbl = recBtn.querySelector('.lbl')!;
    recTimer = window.setInterval(() => (lbl.textContent = `Stop (${Math.floor((performance.now() - t0) / 1000)}s)`), 250);
    rec.stop().then(finish);
  } else rec.stop();
});
function finish(blob: Blob) {
  clearInterval(recTimer);
  recBtn.querySelector('.lbl')!.textContent = 'Record clip';
  recBtn.setAttribute('aria-pressed', 'false');
  recHud.hidden = true;
  (window as unknown as { __clip: unknown }).__clip = { size: blob.size, type: blob.type, source: rec?.source };
  rec = null;
  download(blob);
}

// Render loop.
const loop = (now: number) => {
  stage.frame(now);
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
