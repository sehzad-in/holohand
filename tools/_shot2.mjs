import { chromium } from '@playwright/test';
import path from 'node:path';
import { serve } from '../e2e/serve.mjs';
const vid = process.argv[2] || 'pinch-curled';
const s = await serve(0); const port = s.address().port;
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${path.resolve('e2e/.cache/' + vid + '.y4m')}`, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['camera'] });
const p = await ctx.newPage(); await p.addInitScript(() => addEventListener('holohand:error', (e) => (window.__err = e.detail.message))); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(`http://127.0.0.1:${port}/?autostart&delegate=CPU&perf=balanced&debug`);
try { await p.waitForFunction(() => window.HoloHand?.getState().status === 'running', null, { timeout: 90000 }); }
catch { console.log('status', await p.evaluate(() => window.__err), await p.evaluate(() => window.HoloHand?.getState().status), errs); process.exit(1); }
const evs = []; await p.exposeFunction('__ev', (e) => evs.push(e));
await p.evaluate(() => HoloHand.on('*', (d) => { if (!['move', 'frame', 'drag', 'pose', 'status', 'scroll', 'zoom'].includes(d.type)) window.__ev(d.type + (d.finger ? ':' + d.finger : d.direction ? ':' + d.direction : '')); }));
await p.waitForTimeout(Number(process.argv[3] || 9000));
await p.screenshot({ path: `/tmp/shots/dbg-${vid}.png` });
await p.click('#settings'); await p.waitForTimeout(300);
await p.screenshot({ path: '/tmp/shots/settings2.png' });
console.log(evs.join(' '), errs, await p.evaluate(() => HoloHand.getState().fps));
await b.close(); s.close();
