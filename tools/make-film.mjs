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
  window.__film = { result: { landmarks: [], handedness: [] }, log: [] };
  addEventListener('DOMContentLoaded', () => window.HoloHand.on('*', (d) => { if (!['move', 'frame', 'drag', 'scroll'].includes(d.type)) window.__film.log.push(`${Math.round(performance.now())} ${d.type} ${d.direction || d.pose || ''}`); }));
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
  await page.evaluate(async ([r, src, skip]) => {
    window.__film.result = r;
    window.__filmSkip = skip;
    if (!src) return;
    const im = new Image();
    im.src = src;
    await im.decode();
    window.__film.cam.getContext('2d').drawImage(im, 0, 0);
  }, [landmarks[i], img, !paint]);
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
console.log(`frames ${from}-${to - 1} done, scene ${await page.evaluate(() => window.__scene)}, grab dx ${await page.evaluate(() => getComputedStyle(document.getElementById('grab')).getPropertyValue('--dx'))}`);
}

// ---------- Encode ----------
// The demo's film grain is per-frame noise; a light temporal denoise keeps the encode small without softening edges.
fs.mkdirSync(OUT, { recursive: true });
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
const mp4 = path.join(OUT, 'hero.mp4');
ff(['-framerate', String(FPS), '-i', path.join(FRAMES, '%05d.jpg'), '-vf', 'hqdn3d=9:7:12:9', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
// README hero: animated WebP keeps the full 60 fps at a fraction of a GIF's size, and GitHub, npm and every
// current browser display it inline.
ff(['-i', mp4, '-vf', 'fps=60,scale=800:-1:flags=lanczos', '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', '70', '-compression_level', '5', '-loop', '0', path.join(OUT, 'hero.webp')]);
// Small GIF for places that only take GIFs (Product Hunt, some chat apps).
const pal = path.join(CACHE, 'pal.png');
const gifFilter = 'fps=20,scale=400:-1:flags=lanczos';
ff(['-t', '7', '-i', mp4, '-vf', `${gifFilter},palettegen=max_colors=64:stats_mode=diff`, pal]);
ff(['-t', '7', '-i', mp4, '-i', pal, '-lavfi', `${gifFilter}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, path.join(OUT, 'hero.gif')]);
for (const f of ['hero.mp4', 'hero.webp', 'hero.gif']) console.log(`${f} ${Math.round(fs.statSync(path.join(OUT, f)).size / 1024)} KB`);
