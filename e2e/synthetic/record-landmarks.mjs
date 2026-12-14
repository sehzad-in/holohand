// Records REAL MediaPipe HandLandmarker output (VIDEO mode) for each synthetic video
// into packages/holohand/test/fixtures/*.json, for deterministic Vitest replay of the gesture engine.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { serve } from '../serve.mjs';
import { makeVideos, videoPath } from './make-videos.mjs';
import { timelines } from './timelines.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'packages/holohand/test/fixtures');
const names = process.argv.slice(2).length ? process.argv.slice(2) : ['pinch-click', 'pinch-drag', 'swipe', 'palm-scroll', 'fist', 'two-hand'];

await makeVideos(names);
fs.mkdirSync(OUT, { recursive: true });
const server = await serve(0);
const port = server.address().port;
const r4 = (v) => Math.round(v * 1e4) / 1e4;
for (const name of names) {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${videoPath(name)}`, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['camera'] });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__frames = [];
    addEventListener('DOMContentLoaded', () => HoloHand.on('frame', ({ hands, t }) => window.__frames.push({ t, vt: document.querySelector('holohand-overlay').shadowRoot.querySelector('video').currentTime, hands })));
  });
  await page.goto(`http://127.0.0.1:${port}/e2e/pages/click.html?record`);
  await page.waitForFunction(() => window.__frames.some((f) => f.hands.length), null, { timeout: 90_000 });
  // Wait for the video to wrap, then capture exactly one loop starting from t=0 of the clip.
  const dur = timelines[name].duration;
  await page.waitForTimeout((dur * 2 + 1) * 1000);
  const frames = await page.evaluate(() => window.__frames);
  await browser.close();
  // Pick the second full loop: from the first frame with vt >= dur to vt < 2*dur.
  const loop = frames.filter((f) => f.vt >= dur && f.vt < dur * 2);
  const t0 = loop[0].t;
  const data = {
    name,
    source: 'MediaPipe HandLandmarker (VIDEO mode, CPU) on e2e/synthetic timeline "' + name + '"',
    duration: dur,
    aspect: 4 / 3,
    frames: loop.map((f) => ({
      t: Math.round(f.t - t0),
      hands: f.hands.map((h) => ({ handedness: h.handedness, landmarks: h.landmarks.map((l) => ({ x: r4(l.x), y: r4(l.y), z: r4(l.z) })) })),
    })),
  };
  fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify(data));
  console.log(`fixture ${name}: ${data.frames.length} frames`);
}
server.close();
