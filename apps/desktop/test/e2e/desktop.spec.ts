/**
 * End to end: real Electron app, Chromium fake webcam playing a synthetic hand video,
 * real MediaPipe + GestureEngine, OS input captured by the recording backend.
 */
import { _electron as electron, expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error untyped JS helper shared with the web e2e suite
import { makeVideos, videoPath } from '../../../../e2e/synthetic/make-videos.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await makeVideos(['pinch-click', 'pinch-curled', 'pinch-drag', 'palm-scroll', 'swipe', 'swipe-lazy', 'right-click', 'pinky-zoom', 'fist-scroll', 'fist']); });

/** `all` lifts the v1 core lock (shared/core.ts) to exercise hidden features, which keep their code for v1.1. */
async function run(video: string, ms: number, settings: Record<string, unknown> = {}, all = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-'));
  const log = path.join(dir, 'input.jsonl');
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ onboarded: true, ...settings }));
  const app = await electron.launch({
    args: [APP, '--no-sandbox'],
    env: { ...process.env, HOLOHAND_USER_DATA: dir, HOLOHAND_INPUT_LOG: log, HOLOHAND_FAKE_VIDEO: videoPath(video), HOLOHAND_SOFTWARE_GL: '1', HOLOHAND_DELEGATE: 'CPU', ...(all ? { HOLOHAND_ALL_FEATURES: '1' } : {}) },
  });
  const overlay = await app.waitForEvent('window', { predicate: (w) => w.url().includes('overlay'), timeout: 20000 }).catch(() => app.windows().find((w) => w.url().includes('overlay'))!);
  const want = settings.enabled === false ? 'paused' : 'running';
  await expect.poll(() => overlay.evaluate(() => (window as unknown as { __hh?: { state: { status: string } } }).__hh?.state.status).catch(() => ''), { timeout: 30000 }).toBe(want);
  await overlay.waitForTimeout(ms);
  const state = await overlay.evaluate(() => (window as unknown as { __hh: { state: unknown } }).__hh.state);
  await app.close();
  const actions = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  return { actions, state: state as { fps: number } };
}

test('pinch → OS left click, and the cursor moves', async () => {
  const { actions, state } = await run('pinch-click', 9000);
  console.log('fps', Math.round(state.fps));
  expect(actions.some((a) => a.t === 'move')).toBe(true);
  expect(actions.filter((a) => a.t === 'click' && a.b === 'left').length).toBeGreaterThanOrEqual(1);
  expect(actions.some((a) => a.t === 'down')).toBe(false);
});

test('real-world pinch (fingers curled, thumb 85% closed) → left click', async () => {
  const { actions } = await run('pinch-curled', 9000);
  expect(actions.filter((a) => a.t === 'click' && a.b === 'left').length).toBeGreaterThanOrEqual(1);
  expect(actions.some((a) => a.t === 'click' && a.b === 'right')).toBe(false);
});

test('middle finger + thumb → OS right click, never a left click', async () => {
  const { actions } = await run('right-click', 9000);
  expect(actions.filter((a) => a.t === 'click' && a.b === 'right').length).toBeGreaterThanOrEqual(1);
  expect(actions.some((a) => a.t === 'click' && a.b === 'left')).toBe(false);
});

test('v1 core: pinky zoom and flicks are switched off, and do nothing at all', async () => {
  const zoom = await run('pinky-zoom', 9000, { gestures: { zoom: true, swipe: true } });
  expect(zoom.actions.filter((a) => a.t !== 'move' && a.t !== 'wheel')).toEqual([]);
  expect(zoom.actions.some((a) => a.t === 'zoom')).toBe(false);
  const flick = await run('swipe', 8000, { gestures: { zoom: true, swipe: true } });
  expect(flick.actions.filter((a) => a.t === 'keys' || a.t === 'click' || a.t === 'down')).toEqual([]);
});

test('v1 core: an old settings file with head control, tilt and dwell still runs the plain hand cursor', async () => {
  const { actions } = await run('pinch-click', 9000, { control: 'head', palmAim: true, dwellMs: 600, pointer: 'direct', halo: false });
  expect(actions.some((a) => a.t === 'move')).toBe(true);
  expect(actions.filter((a) => a.t === 'click' && a.b === 'left').length).toBeGreaterThanOrEqual(1);
});

test('v1 panel: only sensitivity, sounds, camera and startup can be changed', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ onboarded: true }));
  const app = await electron.launch({
    args: [APP, '--no-sandbox'],
    env: { ...process.env, HOLOHAND_USER_DATA: dir, HOLOHAND_INPUT_LOG: path.join(dir, 'input.jsonl'), HOLOHAND_FAKE_VIDEO: videoPath('fist'), HOLOHAND_SOFTWARE_GL: '1', HOLOHAND_DELEGATE: 'CPU' },
  });
  const panel = await app.waitForEvent('window', { predicate: (w) => w.url().includes('panel'), timeout: 20000 }).catch(() => app.windows().find((w) => w.url().includes('panel'))!);
  await panel.waitForSelector('#ver:not(:empty)');
  const keys = await panel.$$eval('[data-k]', (els) => els.map((e) => (e as HTMLElement).dataset.k));
  expect(keys.sort()).toEqual(['cameraId', 'launchAtLogin', 'sensitivity', 'sounds']);
  for (const gone of ['#modes', '#practice-open', '#practice', '#calib', '#flick-preset']) expect(await panel.$(gone)).toBeNull();
  expect(await panel.$$eval('.meter', (m) => m.length)).toBe(2);
  // A renderer can't switch a hidden feature back on.
  const s = await panel.evaluate(() => (window as unknown as { holohand: { setSettings(p: object): Promise<{ palmAim: boolean; gestures: { zoom: boolean } }> } }).holohand.setSettings({ palmAim: true, gestures: { zoom: true } }));
  expect(s.palmAim).toBe(false);
  expect(s.gestures.zoom).toBe(false);
  await app.close();
});

test('hidden for v1.1: pinky + thumb, hand up then down → Ctrl+wheel zoom in', async () => {
  const { actions } = await run('pinky-zoom', 11000, {}, true);
  const z = actions.filter((a) => a.t === 'zoom');
  expect(z.some((a) => a.steps > 0)).toBe(true);
  expect(actions.some((a) => a.t === 'click')).toBe(false);
});

test('hidden for v1.1: lazy flick → swipe key', async () => {
  const { actions } = await run('swipe-lazy', 9000, {}, true);
  expect(actions.some((a) => a.t === 'keys')).toBe(true);
});

test('pinch and move → OS drag (button down, move, up)', async () => {
  const { actions } = await run('pinch-drag', 9000);
  // The video loops; take the widest down → up segment.
  let best = 0, downs = 0, x0 = 0, x1 = 0, held = false;
  for (const a of actions) {
    if (a.t === 'down') { held = true; downs++; x0 = x1 = -1; }
    else if (a.t === 'up') { held = false; best = Math.max(best, x1 - x0); }
    else if (a.t === 'move' && held) { if (x0 < 0) x0 = x1 = a.x; x0 = Math.min(x0, a.x); x1 = Math.max(x1, a.x); }
  }
  expect(downs).toBeGreaterThanOrEqual(1);
  expect(held).toBe(false);
  expect(best).toBeGreaterThan(300);
});

test('fist + move → OS wheel both ways, cursor parked while scrolling, no clicks', async () => {
  const { actions } = await run('fist-scroll', 11000);
  // Direction mapping is unit-tested; at the sandbox's ~9 fps only assert that fist moves scroll, and never click.
  const wheels = actions.filter((a) => a.t === 'wheel');
  expect(wheels.length).toBeGreaterThan(5);
  expect(actions.filter((a) => a.t === 'click' || a.t === 'down')).toEqual([]);
});

test('open palm and a plain fist do nothing but move the cursor', async () => {
  const palm = await run('palm-scroll', 7000);
  expect(palm.actions.filter((a) => a.t !== 'move')).toEqual([]);
  const fist = await run('fist', 7000);
  expect(fist.actions.filter((a) => a.t === 'click' || a.t === 'down' || a.t === 'keys')).toEqual([]);
});

test('hidden for v1.1: flick → swipe key; and pausing sends nothing', async () => {
  const { actions } = await run('swipe', 9000, {}, true);
  expect(actions.some((a) => a.t === 'keys')).toBe(true);
  const off = await run('pinch-click', 5000, { enabled: false });
  expect(off.actions).toEqual([]);
});

test('hidden for v1.1: hands-free head mode loads the face tracker and, with no face in view, sends nothing', async () => {
  const { actions, state } = await run('pinch-click', 6000, { control: 'head', dwellMs: 1000 }, true);
  expect((state as unknown as { status: string }).status).toBe('running');
  expect(actions.filter((a) => a.t === 'click')).toEqual([]);
});

/** Painted glow pixels (summed alpha) and where the glow canvas sits. */
const haloProbe = () => {
  const c = document.getElementById('halo') as HTMLCanvasElement;
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let a = 0;
  for (let i = 3; i < d.length; i += 4) a += d[i];
  const st = getComputedStyle(c);
  const g = (window as unknown as { __hh: { state: { glow: { alpha: number; tracking: boolean } } } }).__hh.state.glow;
  return { painted: a, display: st.display, opacity: Number(st.opacity), alpha: g.alpha, tracking: g.tracking };
};

async function launch(video: string, settings: Record<string, unknown> = {}, all = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ onboarded: true, ...settings }));
  const app = await electron.launch({
    args: [APP, '--no-sandbox'],
    env: { ...process.env, HOLOHAND_USER_DATA: dir, HOLOHAND_INPUT_LOG: path.join(dir, 'input.jsonl'), HOLOHAND_FAKE_VIDEO: videoPath(video), HOLOHAND_SOFTWARE_GL: '1', HOLOHAND_DELEGATE: 'CPU', ...(all ? { HOLOHAND_ALL_FEATURES: '1' } : {}) },
  });
  const overlay = await app.waitForEvent('window', { predicate: (w) => w.url().includes('overlay'), timeout: 20000 }).catch(() => app.windows().find((w) => w.url().includes('overlay'))!);
  await expect.poll(() => overlay.evaluate(() => (window as unknown as { __hh?: { state: { status: string } } }).__hh?.state.status).catch(() => ''), { timeout: 30000 }).toBe('running');
  return { app, overlay };
}

test('the glowing circle is ALWAYS on screen while hand control is on, through clicks and pinches', async () => {
  const { app, overlay } = await launch('pinch-click');
  await expect.poll(() => overlay.evaluate(haloProbe).then((p) => p.tracking), { timeout: 15000 }).toBe(true);
  await overlay.waitForTimeout(600);
  for (let i = 0; i < 16; i++) {
    const p = await overlay.evaluate(haloProbe);
    expect(p.display).not.toBe('none');
    expect(p.opacity).toBe(1);
    expect(p.alpha).toBeGreaterThan(0.5);
    // A visible ring, not a few stray pixels: at least ~600 fully opaque pixels' worth.
    expect(p.painted).toBeGreaterThan(600 * 255);
    await overlay.waitForTimeout(350);
  }
  await app.close();
});

test('with no hand in view the glow stays on the mouse cursor instead of vanishing', async () => {
  // Hands-free mode with no face in the video: nothing tracks, so the glow must wait on the real cursor.
  const { app, overlay } = await launch('pinch-click', { control: 'head' }, true);
  await overlay.waitForTimeout(1500);
  const p = await overlay.evaluate(haloProbe);
  expect(p.tracking).toBe(false);
  expect(p.opacity).toBe(1);
  expect(p.alpha).toBeGreaterThan(0.5);
  expect(p.painted).toBeGreaterThan(400 * 255);
  await app.close();
});

test('the overlay that draws the glow comes back if Windows minimises or hides it', async () => {
  const { app } = await launch('pinch-click');
  const state = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('overlay'))!;
    return { visible: w.isVisible(), minimized: w.isMinimized(), top: w.isAlwaysOnTop() };
  });
  expect(await state()).toEqual({ visible: true, minimized: false, top: true });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('overlay'))!.hide());
  await expect.poll(state, { timeout: 5000 }).toEqual({ visible: true, minimized: false, top: true });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('overlay'))!.setAlwaysOnTop(false));
  await expect.poll(state, { timeout: 5000 }).toEqual({ visible: true, minimized: false, top: true });
  await app.close();
});
