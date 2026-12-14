// Debug helper: runs a page against a synthetic fake-webcam video and prints the gesture event log.
// Usage: node tools/trace-gestures.mjs <video> [page] [seconds]   (needs `node e2e/serve.mjs` running)
import { chromium } from '@playwright/test';
const vid = process.argv[2] || 'pinch-click', page = process.argv[3] || 'e2e/pages/click.html', secs = Number(process.argv[4] || 9);
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',`--use-file-for-fake-video-capture=${new URL('../e2e/.cache/', import.meta.url).pathname}${vid}.y4m`,'--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['camera'] });
const p = await ctx.newPage();
p.on('pageerror', e => console.log('pageerror', e.message));
await p.addInitScript(() => { window.__ev = []; window.addEventListener('DOMContentLoaded', () => HoloHand.on('*', (d) => { if (d.type !== 'move' && d.type !== 'status') window.__ev.push(`${d.type}${d.direction ? ':' + d.direction : ''}${d.pose ? ':' + d.pose : ''} @${Math.round(d.clientX)},${Math.round(d.clientY)}${d.scale ? ' s=' + d.scale.toFixed(2) : ''}${d.dy ? ' dy=' + d.dy.toFixed(3) : ''}`); })); });
await p.goto('http://127.0.0.1:4173/' + page);
await p.waitForTimeout(secs * 1000);
console.log((await p.evaluate(() => window.__ev)).join('\n'));
await p.screenshot({ path: '/tmp/dbg3.png' });
await b.close();
