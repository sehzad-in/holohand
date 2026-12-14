// Generates README media from the REAL demo driven by the synthetic-hand fake webcam:
//   docs/media/hero.gif, docs/media/hero.mp4, apps/demo/public/og.png (1200x630).
// Usage: pnpm build && pnpm media
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { serve } from '../e2e/serve.mjs';
import { makeVideos, videoPath } from '../e2e/synthetic/make-videos.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/media');
const TMP = path.join(ROOT, 'e2e/.cache/media');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

await makeVideos(['showreel']);
const server = await serve(0);
const base = `http://127.0.0.1:${server.address().port}`;
const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${videoPath('showreel')}`, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ args });

// 1) Hero clip: Playwright's video recorder captures the page, overlay cursor and preview included.
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['camera'], recordVideo: { dir: TMP, size: { width: 1280, height: 720 } } });
const page = await ctx.newPage();
const pageStart = Date.now();
await page.addInitScript(() => {
  addEventListener('DOMContentLoaded', () => window.HoloHand.on('handfound', () => {
    const sr = document.querySelector('holohand-overlay').shadowRoot;
    if (!sr.querySelector('#media-css')) sr.appendChild(Object.assign(document.createElement('style'), { id: 'media-css', textContent: '.fps{display:none}' }));
    if (window.__found) return;
    window.__found = { wall: Date.now(), cam: document.querySelector('holohand-overlay').shadowRoot.querySelector('video').currentTime };
  }));
});
await page.goto(`${base}/?autostart&media&delegate=CPU&perf=balanced`);
await page.waitForFunction(() => window.__found, null, { timeout: 90_000 });
const found = await page.evaluate(() => window.__found);
// The fake webcam starts the showreel file when the camera opens; the performance begins 3 s into it.
const showStart = (found.wall - pageStart) / 1000 - found.cam + 3;
await page.waitForTimeout(Math.max(0, (showStart + 15.2) * 1000 - (Date.now() - pageStart)));
const video = page.video();
await ctx.close();
const raw = await video.path();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, showStart - 0.2)), '-i', raw, '-t', '15', '-vf', 'fps=30,scale=1280:-2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-movflags', '+faststart', path.join(OUT, 'hero.mp4')]);
// GIF: 2-pass palette, 960 px wide, 15 fps, first 10 s (grab, swipe, two-hand zoom).
const pal = path.join(TMP, 'pal.png');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-t', '11.5', '-i', path.join(OUT, 'hero.mp4'), '-vf', 'fps=10,scale=640:-1:flags=lanczos,palettegen=max_colors=96:stats_mode=diff', pal]);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-t', '11.5', '-i', path.join(OUT, 'hero.mp4'), '-i', pal, '-lavfi', 'fps=10,scale=640:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle', path.join(OUT, 'hero.gif')]);

// 2) OG image: compose a 1200x630 card around a live screenshot of the Core scene.
const ctx2 = await browser.newContext({ viewport: { width: 1200, height: 630 }, permissions: ['camera'] });
const p2 = await ctx2.newPage();
await p2.goto(`${base}/?autostart&media&delegate=CPU&perf=balanced&scene=1`);
await p2.waitForFunction(() => window.HoloHand?.getState().hands > 0, null, { timeout: 90_000 });
await p2.addStyleTag({ content: '.core-copy,.legend,.bar{display:none!important} holohand-overlay{--hh-coach-bottom:-300px;--hh-toast-top:-300px}' });
await p2.evaluate(() => document.querySelector('holohand-overlay').shadowRoot.appendChild(Object.assign(document.createElement('style'), { textContent: '.fps{display:none}' })));
await p2.waitForTimeout(2500);
const shot = (await p2.screenshot({ type: 'png' })).toString('base64');
await p2.setContent(`<!doctype html><html><head><style>
  body{margin:0;width:1200px;height:630px;position:relative;overflow:hidden;background:#040914;font-family:'Chakra Petch',system-ui,sans-serif}
  img{position:absolute;inset:0;width:1200px;height:630px;object-fit:cover;filter:saturate(1.1)}
  .shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(4,9,20,.96) 0%,rgba(4,9,20,.8) 42%,rgba(4,9,20,0) 70%)}
  .t{position:absolute;left:64px;top:150px;color:#f3fdff}
  h1{margin:0;font-size:92px;line-height:.92;letter-spacing:-.03em;text-shadow:0 0 40px rgba(94,242,255,.4)}
  p{margin:22px 0 0;font:400 30px/1.3 'IBM Plex Sans',system-ui,sans-serif;color:#c4dbe6;max-width:520px}
  .chip{position:absolute;left:64px;bottom:60px;padding:12px 20px;border-radius:999px;border:1.5px solid rgba(94,242,255,.6);color:#5ef2ff;font-size:24px;background:rgba(4,9,20,.7)}
</style></head><body><img src="data:image/png;base64,${shot}"><div class="shade"></div>
<div class="t"><h1>HoloHand</h1><p>Control any webpage with your hands. One script tag. Runs on your device.</p></div>
<div class="chip">✦ Pinch, swipe, scroll, zoom</div></body></html>`);
await p2.waitForTimeout(500);
await p2.screenshot({ path: path.join(ROOT, 'apps/demo/public/og.png') });
fs.copyFileSync(path.join(ROOT, 'apps/demo/public/og.png'), path.join(OUT, 'og.png'));
await ctx2.close();
await browser.close();
server.close();
for (const f of ['hero.mp4', 'hero.gif', 'og.png']) console.log(f, (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0) + ' KB');
