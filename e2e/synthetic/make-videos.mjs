// Renders scripted synthetic-hand timelines to .y4m files for Chromium's fake webcam
// (--use-file-for-fake-video-capture). Output is cached in e2e/.cache and keyed by a source hash.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { serve } from '../serve.mjs';
import { timelines, FPS } from './timelines.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CACHE = path.resolve(HERE, '../.cache');

function sourceHash() {
  const h = crypto.createHash('sha1');
  for (const f of ['hand-renderer.js', 'timelines.mjs', 'make-videos.mjs']) h.update(fs.readFileSync(path.join(HERE, f)));
  return h.digest('hex').slice(0, 10);
}

export const videoPath = (name) => path.join(CACHE, `${name}.y4m`);

export async function makeVideos(names = Object.keys(timelines), { force = false } = {}) {
  fs.mkdirSync(CACHE, { recursive: true });
  const hash = sourceHash();
  const stamp = (n) => path.join(CACHE, `${n}.hash`);
  const fresh = (n) => !force && fs.existsSync(videoPath(n)) && fs.existsSync(stamp(n)) && fs.readFileSync(stamp(n), 'utf8') === hash;
  const todo = names.filter((n) => !fresh(n));
  if (!todo.length) return;
  const server = await serve(0);
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/e2e/synthetic/render.html`);
  await page.waitForFunction(() => window.ready);
  for (const name of todo) {
    const tl = timelines[name];
    const dir = fs.mkdtempSync(path.join(CACHE, `${name}-`));
    const n = Math.round(tl.duration * FPS);
    for (let i = 0; i < n; i++) {
      const url = await page.evaluate((p) => window.renderPoses(p), tl.at(i / FPS));
      fs.writeFileSync(path.join(dir, `${String(i).padStart(5, '0')}.png`), Buffer.from(url.split(',')[1], 'base64'));
    }
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%05d.png'), '-pix_fmt', 'yuv420p', '-f', 'yuv4mpegpipe', videoPath(name)]);
    // Keep an mp4 preview next to it for humans.
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%05d.png'), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', path.join(CACHE, `${name}.mp4`)]);
    fs.rmSync(dir, { recursive: true });
    fs.writeFileSync(stamp(name), hash);
    console.log(`fake webcam video: ${name} (${n} frames)`);
  }
  await browser.close();
  server.close();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const names = process.argv.slice(2);
  await makeVideos(names.length ? names : undefined, { force: true });
}
