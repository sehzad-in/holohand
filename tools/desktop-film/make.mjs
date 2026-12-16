// Renders the desktop app hero film (docs/media/desktop-hero.mp4 + .webp) at a true 60 fps, frame by frame.
//
//   1. A synthetic hand (e2e/synthetic, timeline "desktopreel") is rendered at 30 fps and tracked by REAL MediaPipe.
//   2. The desktop app's own pipeline (GestureEngine + DesktopMapper with the v1 core settings, cursor easing from
//      overlay.ts) turns those landmarks into the clicks, drags, right clicks and scrolls the app would send to Windows.
//   3. Those actions drive a mock desktop (tools/desktop-film/scene.html). The scene is a prop: its icons, photos and
//      menu are placed where the real gestures landed. The glowing circle is drawn with the app's halo code.
//
// Usage: pnpm build && node tools/desktop-film/make.mjs [--force]   (--force re-tracks the hand)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { track } from './track.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const CACHE = path.join(ROOT, 'e2e/.cache/desktop-film');
const OUT = path.join(ROOT, 'docs/media');
const CAM_FPS = 30, FPS = 60;
const START = 2; // timeline seconds where filming starts (after the lead-in)
const LENGTH = 15.6;
const SHARDS = Number(process.env.FILM_SHARDS || 4);
const shardArg = process.argv.find((a) => a.startsWith('--shard='));

const lmFile = path.join(CACHE, 'landmarks.json');
const landmarks = !process.argv.includes('--force') && fs.existsSync(lmFile) ? JSON.parse(fs.readFileSync(lmFile, 'utf8')) : await track(ROOT, CACHE, CAM_FPS);
await build({ entryPoints: [path.join(HERE, 'sim.ts')], bundle: true, format: 'esm', platform: 'node', outfile: path.join(CACHE, 'sim.mjs'), logLevel: 'error' });
const { simulate } = await import(pathToFileURL(path.join(CACHE, 'sim.mjs')).href + '?' + Date.now());
const all = simulate(landmarks, CAM_FPS, FPS, 16 / 9);
const frames = all.slice(START * FPS, Math.round((START + LENGTH) * FPS));
while (frames.length < LENGTH * FPS) frames.push({ ...frames[frames.length - 1], actions: [], cues: [] });

// Where the real gestures landed.
const at = (pred, n = 0) => { const f = frames.filter((f) => f.actions.some(pred))[n]; if (!f) throw new Error('gesture missing from the film'); return { x: f.x, y: f.y, t: frames.indexOf(f) / FPS }; };
const pts = {
  click1: at((a) => a.t === 'click' && a.b === 'left', 0),
  dragFrom: at((a) => a.t === 'down'),
  dragTo: at((a) => a.t === 'up'),
  rclick: at((a) => a.t === 'click' && a.b === 'right'),
  menuClick: at((a) => a.t === 'click' && a.b === 'left', 1),
  fist: (() => { const f = frames.find((f) => f.scrolling); return { x: f.x, y: f.y, t: frames.indexOf(f) / FPS }; })(),
};
const lost = frames.findIndex((f, i) => i > 0 && !f.visible) / FPS;
const M = '#8ff5e1', O = '#ffc27a', V = '#e59cff';
const caps = [
  [0.1, pts.click1.t - 0.55, 'Move your hand', M, 'the cursor follows'],
  [pts.click1.t - 0.55, pts.click1.t + 0.7, 'Index + thumb', M, 'click'],
  [pts.dragFrom.t - 0.75, pts.dragTo.t + 0.4, 'Pinch and move', M, 'drag'],
  [pts.rclick.t - 0.6, pts.rclick.t + 0.6, 'Middle + thumb', O, 'right click'],
  [pts.menuClick.t - 0.5, pts.menuClick.t + 0.5, 'Index + thumb', M, 'click'],
  [pts.fist.t - 0.3, pts.fist.t + 2.2, 'Make a fist', V, 'scroll'],
  [pts.fist.t + 2.4, Math.max(lost + 0.6, pts.fist.t + 4.2), 'Lower your hand', M, 'nothing happens'],
];
const endAt = Math.max(lost + 0.8, LENGTH - 2.2);
const camFiles = fs.readdirSync(path.join(CACHE, 'cam')).sort().map((f) => pathToFileURL(path.join(CACHE, 'cam', f)).href);
const slim = frames.map((f) => ({ x: f.x, y: f.y, visible: f.visible, fingers: f.fingers, thr: f.thr, dragging: f.dragging, scrolling: f.scrolling, actions: f.actions, cues: f.cues, cam: f.cam, landmarks: f.landmarks && f.landmarks.map((p) => ({ x: +p.x.toFixed(4), y: +p.y.toFixed(4) })) }));
const scene = { frames: slim, pts, caps, endAt, camFiles };

const html = fs.readFileSync(path.join(HERE, 'scene.html'), 'utf8')
  .replaceAll('__FONTS__', pathToFileURL(path.join(ROOT, 'node_modules/.pnpm/node_modules/@fontsource-variable')).href)
  .replaceAll('__ROOT__', pathToFileURL(ROOT).href);
const sceneFile = path.join(CACHE, 'scene.html');
fs.writeFileSync(path.join(CACHE, 'scene.json.js'), 'window.SCENE=' + JSON.stringify(scene) + ';');
fs.writeFileSync(sceneFile, html.replace('<script>', '<script src="scene.json.js"></script>\n<script>'));

async function open() {
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(sceneFile).href);
  await page.waitForFunction(() => window.ready);
  await page.evaluate(() => document.fonts.ready);
  if (errors.length) throw new Error(errors.join('\n'));
  return { browser, page };
}

const FRAMES = path.join(CACHE, 'frames');
if (shardArg) {
  const [k, n] = shardArg.slice(8).split('/').map(Number);
  const { browser, page } = await open();
  const from = Math.floor((frames.length * k) / n), to = Math.floor((frames.length * (k + 1)) / n);
  // Halo alpha and other eased state depend on earlier frames: replay from the start without screenshots.
  for (let i = 0; i < from; i++) await page.evaluate((i) => window.render(i), i);
  for (let i = from; i < to; i++) {
    await page.evaluate((i) => window.render(i), i);
    await page.screenshot({ path: path.join(FRAMES, `${String(i).padStart(5, '0')}.png`) });
    if ((i - from) % 60 === 0) console.log(`frames ${i - from}/${to - from}`);
  }
  await browser.close();
  process.exit(0);
}

console.log('gestures:', JSON.stringify(pts));
{
  const { browser, page } = await open();
  const check = await page.evaluate(() => window.CHECK());
  console.log('layout check:', JSON.stringify(check));
  if (Object.values(check).some((v) => !v)) throw new Error('scene layout does not match where the gestures landed');
  if (process.argv.includes('--still')) {
    for (const t of [0.5, pts.click1.t + 0.5, (pts.dragFrom.t + pts.dragTo.t) / 2, pts.rclick.t + 0.5, pts.menuClick.t + 0.6, pts.fist.t + 1.2, endAt + 1]) {
      const i = Math.min(frames.length - 1, Math.round(t * FPS));
      for (let j = 0; j <= i; j++) await page.evaluate((j) => window.render(j), j);
      await page.screenshot({ path: path.join(CACHE, `still-${t.toFixed(1)}.png`) });
      await page.reload(); await page.waitForFunction(() => window.ready); await page.evaluate(() => document.fonts.ready);
    }
    await browser.close();
    process.exit(0);
  }
  await browser.close();
}
fs.rmSync(FRAMES, { recursive: true, force: true });
fs.mkdirSync(FRAMES, { recursive: true });
await Promise.all(Array.from({ length: SHARDS }, (_, k) => new Promise((res, rej) => {
  const c = spawn(process.execPath, [fileURLToPath(import.meta.url), `--shard=${k}/${SHARDS}`], { stdio: ['ignore', 'pipe', 'inherit'] });
  c.stdout.on('data', (d) => process.stdout.write(`[shard ${k}] ${d}`));
  c.on('exit', (code) => (code ? rej(new Error(`shard ${k} exited ${code}`)) : res()));
})));
fs.mkdirSync(OUT, { recursive: true });
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
ff(['-framerate', String(FPS), '-i', path.join(FRAMES, '%05d.png'), '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(OUT, 'desktop-hero.mp4')]);
ff(['-i', path.join(OUT, 'desktop-hero.mp4'), '-vf', 'fps=24,scale=800:-1:flags=lanczos', '-c:v', 'libwebp', '-quality', '62', '-compression_level', '6', '-loop', '0', '-an', path.join(OUT, 'desktop-hero.webp')]);
ff(['-ss', String(pts.rclick.t + 0.45), '-i', path.join(OUT, 'desktop-hero.mp4'), '-frames:v', '1', '-q:v', '3', path.join(OUT, 'desktop-poster.jpg')]);
for (const f of ['desktop-hero.mp4', 'desktop-hero.webp', 'desktop-poster.jpg']) console.log(f, (fs.statSync(path.join(OUT, f)).size / 1e6).toFixed(2), 'MB');
