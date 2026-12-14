// Renders the README hero film at a true 60 fps, frame by frame, so it can never stutter.
//
//   Pass A: the synthetic hand (e2e/synthetic) is rendered for every 1/60 s of the showreel timeline and
//           REAL MediaPipe HandLandmarker (VIDEO mode) tracks it. Landmarks + small camera frames are cached.
//   Pass B: the real demo runs under a frozen clock (Playwright page.clock). For each frame we hand the
//           library that frame's MediaPipe result through a stand-in vision bundle, show the matching camera
//           frame in the preview, advance time by exactly 1/60 s (rAF, timers, CSS animations) and screenshot.
//
// The gesture engine, synthetic events, overlay and demo all run unmodified; only the clock and the camera
// source are virtual. Usage: pnpm build && node tools/make-film.mjs [--force]
//
//   Sound:  the last shard replays the whole performance, so it records every gesture event with its frame.
//           Those events are scored with the library's own sound add-on (holohand-sounds.js) in an
//           OfflineAudioContext, over a quiet generated pad, and muxed into hero.mp4. All sound is synthesized
//           here: no third-party audio, nothing to license.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { serve } from '../e2e/serve.mjs';
import { timelines } from '../e2e/synthetic/timelines.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'e2e/.cache/film');
const OUT = path.join(ROOT, 'docs/media');
const FPS = 60;
const START = 3; // seconds into the showreel where the hero clip begins
const LENGTH = 15; // seconds of hero clip
const WARM = 1; // seconds simulated before START so tracking and smoothing are settled
const VIEW = { width: 1280, height: 720 };
const SCALE = 1.5; // 1920x1080 output
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const force = process.argv.includes('--force');
const shardArg = process.argv.find((a) => a.startsWith('--shard='));
const encodeOnly = process.argv.includes('--encode-only'); // reuse rendered frames, just re-encode
const SHARDS = Number(process.env.FILM_SHARDS || 3);

const server = await serve(0);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: GL });
const tl = timelines.showreel;
const first = Math.round((START - WARM) * FPS), last = Math.round((START + LENGTH) * FPS);

// ---------- Pass A: landmarks ----------
const hash = crypto.createHash('sha1');
for (const f of ['e2e/synthetic/hand-renderer.js', 'e2e/synthetic/timelines.mjs']) hash.update(fs.readFileSync(path.join(ROOT, f)));
const key = hash.digest('hex').slice(0, 10);
const lmFile = path.join(CACHE, `landmarks-${key}.json`);
let landmarks;
if (!force && fs.existsSync(lmFile)) {
  landmarks = JSON.parse(fs.readFileSync(lmFile, 'utf8'));
  console.log(`pass A: cached (${landmarks.length} frames)`);
} else {
  fs.rmSync(CACHE, { recursive: true, force: true });
  fs.mkdirSync(path.join(CACHE, 'hand'), { recursive: true });
  const page = await browser.newPage();
  await page.goto(`${base}/e2e/synthetic/render.html`);
  await page.waitForFunction(() => window.ready);
  await page.evaluate(async () => {
    const vision = await import('/mediapipe/vision_bundle.mjs');
    const fileset = await vision.FilesetResolver.forVisionTasks(new URL('/mediapipe/wasm', location.href).href);
    window.hl = await vision.HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: new URL('/mediapipe/hand_landmarker.task', location.href).href, delegate: 'CPU' },
      runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    const small = Object.assign(document.createElement('canvas'), { width: 480, height: 360 });
    window.track = (poses, ts) => {
      window.renderPoses(poses);
      const c = document.getElementById('c');
      const r = window.hl.detectForVideo(c, ts);
      small.getContext('2d').drawImage(c, 0, 0, 480, 360);
      return { r: { landmarks: r.landmarks, handedness: r.handedness || r.handednesses }, jpg: small.toDataURL('image/jpeg', 0.85) };
    };
  });
  landmarks = [];
  const t0 = Date.now();
  // Track from 0 so MediaPipe's own temporal state matches a live session; keep the frames we film.
  for (let i = 0; i <= last; i++) {
    const { r, jpg } = await page.evaluate(([poses, ts]) => window.track(poses, ts), [tl.at(i / FPS), Math.round((i * 1000) / FPS) + 1]);
    if (i >= first) {
      landmarks.push(r);
      fs.writeFileSync(path.join(CACHE, 'hand', `${String(i - first).padStart(5, '0')}.jpg`), Buffer.from(jpg.split(',')[1], 'base64'));
    }
    if (i % 120 === 0) console.log(`pass A: ${i}/${last} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  fs.writeFileSync(lmFile, JSON.stringify(landmarks));
  await page.close();
  console.log(`pass A: ${landmarks.length} frames tracked, ${landmarks.filter((l) => l.landmarks.length).length} with hands`);
}

// ---------- Pass B: film the demo ----------
// Frames depend on everything before them (momentum, smoothing), so each shard replays the whole performance
// from the start but only paints and screenshots its own slice. Shards run in parallel, one per CPU core.
const FRAMES = path.join(CACHE, 'frames');
const CAPTURED = landmarks.length - WARM * FPS;
if (!shardArg) {
  await browser.close();
  server.close();
}
if (!shardArg && !encodeOnly) {
  fs.rmSync(FRAMES, { recursive: true, force: true });
  fs.mkdirSync(FRAMES, { recursive: true });
  const { spawn } = await import('node:child_process');
  const t0 = Date.now();
  await Promise.all(Array.from({ length: SHARDS }, (_, k) => new Promise((res, rej) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), `--shard=${k}/${SHARDS}`], { stdio: ['ignore', 'pipe', 'inherit'] });
    child.stdout.on('data', (d) => process.stdout.write(`[shard ${k}] ${d}`));
    child.on('exit', (code) => (code ? rej(new Error(`shard ${k} exited ${code}`)) : res()));
  })));
  const got = fs.readdirSync(FRAMES).length;
  console.log(`pass B: ${got}/${CAPTURED} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (got !== CAPTURED) throw new Error('missing frames');
} else if (shardArg === '--shard=probe') {
  // Determinism probe: fast-forward with random real-time jitter and print the state at a frame.
  const page = await filmShard(Number(process.env.FILM_PROBE), Number(process.env.FILM_PROBE), true);
  console.log((await page.evaluate(() => window.__film.log)).join('\n'));
  process.exit(0);
} else if (shardArg) {
  const [k, n] = shardArg.slice(8).split('/').map(Number);
  const from = Math.floor((CAPTURED * k) / n), to = Math.floor((CAPTURED * (k + 1)) / n);
  await filmShard(from, to);
  await browser.close();
  server.close();
  process.exit(0);
}

async function filmShard(from, to, probe = false) {
const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: SCALE });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
// Stand-in vision bundle: returns the precomputed MediaPipe result for the current film frame.
await page.route('**/mediapipe/vision_bundle.mjs', (route) => route.fulfill({
  contentType: 'text/javascript',
  body: `export const FilesetResolver = { forVisionTasks: async () => ({}) };
    export const HandLandmarker = { createFromOptions: async () => ({ detectForVideo: () => window.__film.result, close() {} }) };`,
}));
await page.addInitScript(() => {
  window.__film = { result: { landmarks: [], handedness: [] }, log: [], events: [], frame: -1 };
  addEventListener('DOMContentLoaded', () => window.HoloHand.on('*', (d) => {
    if (['move', 'frame', 'drag', 'scroll'].includes(d.type)) return;
    window.__film.log.push(`${Math.round(performance.now())} ${d.type} ${d.direction || d.pose || ''}`);
    window.__film.events.push({ f: window.__film.frame, type: d.type, direction: d.direction });
  }));
  // Virtual camera: a canvas we paint each film frame into.
  const cam = Object.assign(document.createElement('canvas'), { width: 480, height: 360 });
  cam.getContext('2d').fillRect(0, 0, 480, 360);
  window.__film.cam = cam;
  navigator.mediaDevices.getUserMedia = async () => cam.captureStream(60);
  navigator.permissions.query = async () => ({ state: 'granted' });
  // The library only detects when the camera's currentTime moves. Tie it to the virtual clock so every frame
  // is detected exactly once, however long the real step took (otherwise parallel shards drift apart).
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get: () => performance.now() / 1000, set() {} });
});
await page.clock.install({ time: new Date('2026-12-14T12:00:00Z') });
// With a frozen clock the load event can stall on timer-driven work, so drive the clock while the page boots.
await page.goto(`${base}/?autostart&media&delegate=CPU&perf=quality`, { waitUntil: 'commit' });
// install() alone lets time keep flowing with the wall clock; pause it so only runFor() moves time.
await page.clock.pauseAt(new Date('2026-12-14T12:00:00.200Z'));
for (let k = 0; ; k++) {
  if (k > 1500) throw new Error('demo never reached running: ' + (await page.evaluate(() => window.HoloHand?.getState().status)));
  // A captured canvas only emits frames when painted; keep it ticking so the preview <video> can start.
  await page.evaluate(() => { const c = window.__film?.cam; if (c) c.getContext('2d').fillRect(0, 0, 1 + (Math.random() * 2 | 0), 1); }).catch(() => {});
  const st = await page.evaluate(() => window.HoloHand?.getState().status).catch((e) => 'eval-error ' + e.message.slice(0, 80));
  if (k % 100 === 0) console.log('boot', k, st);
  if (st === 'running') break;
  await page.clock.runFor(16);
  await page.waitForTimeout(20);
}
// Hide the coach and toasts: the film should show the interaction, not onboarding text.
await page.evaluate(() => {
  const sr = document.querySelector('holohand-overlay').shadowRoot;
  sr.appendChild(Object.assign(document.createElement('style'), { textContent: '.fps,.co,.ts{display:none!important}' }));
});
// Let the intro fade, fonts and scene settle.
await page.evaluate(() => (window.__filmSkip = true));
for (let k = 0; k < 90; k++) await page.clock.runFor(16);

const seen = new WeakMap();
let ms = 0;
const t0 = Date.now();
const end = WARM * FPS + to + (probe ? 1 : 0);
for (let i = 0; i < end; i++) {
  const shoot = !probe && i >= WARM * FPS + from;
  const paint = !probe && i >= WARM * FPS + from - 4; // a few frames early so the preview <video> has caught up
  const img = paint ? `${base}/e2e/.cache/film/hand/${String(i).padStart(5, '0')}.jpg` : null;
  await page.evaluate(async ([r, src, skip, f]) => {
    window.__film.result = r;
    window.__film.frame = f;
    window.__filmSkip = skip;
    if (!src) return;
    const im = new Image();
    im.src = src;
    await im.decode();
    window.__film.cam.getContext('2d').drawImage(im, 0, 0);
  }, [landmarks[i], img, !paint, i - WARM * FPS]);
  const step = Math.round(((i + 1) * 1000) / FPS) - ms;
  ms += step;
  await page.clock.runFor(step);
  // CSS animations and transitions run on real time; pin them to the film clock.
  const nAnim = await page.evaluate((dt) => {
    const store = (window.__animClock ||= new WeakMap());
    const all = document.getAnimations();
    for (const a of all) {
      if (!store.has(a)) { a.pause(); store.set(a, 0); a.currentTime = 0; continue; }
      const t = store.get(a) + dt;
      const end = a.effect?.getComputedTiming().endTime;
      // Finished ones must actually finish, or paused transitions pile up and slow every frame.
      if (typeof end === 'number' && Number.isFinite(end) && t >= end) { a.finish(); store.delete(a); continue; }
      a.pause();
      store.set(a, t);
      a.currentTime = t;
    }
    return all.length;
  }, step);
  if (probe) await page.waitForTimeout(Math.random() * 40);
  if (!shoot) continue;
  await page.waitForTimeout(8); // let the camera canvas reach the preview <video>
  await page.screenshot({ path: path.join(FRAMES, `${String(i - WARM * FPS).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
  if (i % 60 === 0) console.log(`pass B: ${i}/${landmarks.length} (${((Date.now() - t0) / 1000).toFixed(0)} s, ${nAnim} animations)`);
}
if (errors.length) console.log('page errors:', errors);
if (probe) return page;
// The last shard has replayed everything: keep the gesture events (film frame numbers) for the soundtrack.
if (to === CAPTURED) fs.writeFileSync(path.join(CACHE, 'events.json'), JSON.stringify(await page.evaluate(() => window.__film.events.filter((e) => e.f >= 0))));
console.log(`frames ${from}-${to - 1} done, scene ${await page.evaluate(() => window.__scene)}, grab dx ${await page.evaluate(() => getComputedStyle(document.getElementById('grab')).getPropertyValue('--dx'))}`);
}

// ---------- Encode ----------
// The demo's film grain is per-frame noise; a light temporal denoise keeps the encode small without softening edges.
fs.mkdirSync(OUT, { recursive: true });
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
const mp4 = path.join(OUT, 'hero.mp4');
const wav = await score();
const silent = path.join(CACHE, 'hero-silent.mp4');
ff(['-framerate', String(FPS), '-i', path.join(FRAMES, '%05d.jpg'), '-vf', 'hqdn3d=9:7:12:9', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', silent]);
ff(['-i', silent, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', mp4]);
// README hero: animated WebP keeps the full 60 fps at a fraction of a GIF's size, and GitHub, npm and every
// current browser display it inline.
ff(['-i', silent, '-vf', 'fps=60,scale=800:-1:flags=lanczos', '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', '70', '-compression_level', '5', '-loop', '0', path.join(OUT, 'hero.webp')]);
// Small GIF for places that only take GIFs (Product Hunt, some chat apps).
const pal = path.join(CACHE, 'pal.png');
const gifFilter = 'fps=20,scale=400:-1:flags=lanczos';
ff(['-t', '7', '-i', silent, '-vf', `${gifFilter},palettegen=max_colors=64:stats_mode=diff`, pal]);
ff(['-t', '7', '-i', silent, '-i', pal, '-lavfi', `${gifFilter}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, path.join(OUT, 'hero.gif')]);
for (const f of ['hero.mp4', 'hero.webp', 'hero.gif']) console.log(`${f} ${Math.round(fs.statSync(path.join(OUT, f)).size / 1024)} KB`);

// ---------- Soundtrack ----------
async function score() {
  const events = JSON.parse(fs.readFileSync(path.join(CACHE, 'events.json'), 'utf8'));
  const seconds = CAPTURED / FPS;
  const b = await chromium.launch();
  const page = await b.newPage();
  page.on('console', (m) => console.log(m.text()));
  await page.addScriptTag({ path: path.join(ROOT, 'packages/holohand/dist/holohand-sounds.js') });
  const wavB64 = await page.evaluate(async ([events, seconds, fps]) => {
    const { renderOffline, EVENT_SOUNDS, GAPS } = window.HoloHandSounds;
    const SR = 48000;
    const last = {};
    const cues = [];
    for (const e of events) {
      const name = EVENT_SOUNDS[e.type];
      const t = e.f / fps;
      if (!name || (last[name] ?? -1e9) > t - (GAPS[name] ?? 0.05)) continue;
      last[name] = t;
      cues.push({ t, name, detail: { direction: e.direction } });
    }
    const sfx = await renderOffline(cues, seconds, SR);
    // A quiet bed under the gestures: a slow, detuned chord through a breathing low-pass, faded at both ends.
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * SR), SR);
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, 0);
    bus.gain.exponentialRampToValueAtTime(0.11, 2.5);
    bus.gain.setValueAtTime(0.11, seconds - 2.5);
    bus.gain.exponentialRampToValueAtTime(0.0001, seconds);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.4;
    const lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
    lfo.frequency.value = 0.09; lfoGain.gain.value = 420;
    lfo.connect(lfoGain).connect(lp.frequency);
    lfo.start(0);
    lp.connect(bus).connect(ctx.destination);
    [73.42, 110, 146.83, 220, 277.18, 329.63].forEach((f, i) => {
      for (const d of [-4, 4]) {
        const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
        o.type = i < 2 ? 'sine' : 'sawtooth';
        o.frequency.value = f;
        o.detune.value = d + i;
        g.gain.value = i < 2 ? 0.18 : 0.07;
        p.pan.value = (d > 0 ? 1 : -1) * (0.2 + i * 0.1);
        o.connect(g).connect(p).connect(lp);
        o.start(0);
      }
    });
    const pad = await ctx.startRendering();
    // Mix, soft-clip, write 16-bit WAV.
    const n = sfx.length, out = new Int16Array(n * 2);
    let peak = 0;
    for (let c = 0; c < 2; c++) {
      const a = sfx.getChannelData(c), p = pad.getChannelData(c);
      for (let i = 0; i < n; i++) {
        const v = Math.tanh((a[i] + p[i]) * 1.1);
        peak = Math.max(peak, Math.abs(v));
        out[i * 2 + c] = Math.round(v * 32767);
      }
    }
    const head = new DataView(new ArrayBuffer(44));
    const str = (o, s) => [...s].forEach((ch, i) => head.setUint8(o + i, ch.charCodeAt(0)));
    str(0, 'RIFF'); head.setUint32(4, 36 + out.byteLength, true); str(8, 'WAVEfmt ');
    head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 2, true);
    head.setUint32(24, SR, true); head.setUint32(28, SR * 4, true); head.setUint16(32, 4, true); head.setUint16(34, 16, true);
    str(36, 'data'); head.setUint32(40, out.byteLength, true);
    const bytes = new Uint8Array(44 + out.byteLength);
    bytes.set(new Uint8Array(head.buffer), 0);
    bytes.set(new Uint8Array(out.buffer), 44);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    console.log(`score: ${cues.length} cues, peak ${peak.toFixed(2)}`);
    return btoa(bin);
  }, [events, seconds, FPS]);
  await b.close();
  const wav = path.join(CACHE, 'hero.wav');
  fs.writeFileSync(wav, Buffer.from(wavB64, 'base64'));
  console.log(`soundtrack: ${events.length} gesture events -> ${wav}`);
  return wav;
}
