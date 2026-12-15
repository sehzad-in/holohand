import { test, expect } from '@playwright/test';
import { camPage, HOOKS } from './fake-cam';

test('demo: showreel hand grabs a panel and swipes to the next scene', async () => {
  const { browser, page } = await camPage('showreel');
  try {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(HOOKS);
    await page.goto('/?autostart&delegate=CPU&perf=balanced');
    await page.waitForFunction(() => (window as any).__events.some((e: any) => e.type === 'handfound'), null, { timeout: 90_000 });
    await expect(page.locator('#t-pose')).not.toHaveText('waiting');
    // Pinch-drag on the centre panel moves it (pure pointer events in deck.ts).
    await expect.poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('grab')!).getPropertyValue('--dx') || '0')), { timeout: 30_000 }).toBeGreaterThan(60);
    // Open-palm flick -> ArrowRight -> scene 1 (Core). The showreel loops every 15 s; slow CI runners track at
    // ~5 fps and can miss one loop's flick, so allow three loops.
    await expect.poll(() => page.evaluate(() => (window as any).__scene), { timeout: 50_000 }).toBe(1);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test('demo: Record clip produces a branded video file', async () => {
  const { browser, page } = await camPage('showreel');
  try {
    await page.addInitScript(HOOKS);
    await page.goto('/?autostart&delegate=CPU&perf=balanced&record=canvas');
    await page.waitForFunction(() => (window as any).HoloHand?.getState().status === 'running', null, { timeout: 90_000 });
    // A canvas capture stream only emits frames when the canvas repaints. On a slow runner the first frames can come
    // late, and a 2.5 s clip then holds no data at all (size 0). Wait until the hand is tracked so the stage is
    // repainting, and record a little longer.
    await page.waitForFunction(() => (window as any).__events.some((e: any) => e.type === 'handfound'), null, { timeout: 90_000 });
    await page.click('#record');
    await page.waitForTimeout(4000);
    const dl = page.waitForEvent('download');
    await page.click('#record');
    const d = await dl;
    expect(d.suggestedFilename()).toMatch(/^holohand-clip-.*\.(mp4|webm)$/);
    const clip = await page.evaluate(() => (window as any).__clip);
    expect(clip.size).toBeGreaterThan(20_000);
    expect(clip.type).toMatch(/video\/(mp4|webm)/);
  } finally {
    await browser.close();
  }
});

test('demo: mouse fallback works without a camera', async ({ browser }) => {
  const page = await (await browser.newContext({ permissions: [] })).newPage();
  await page.goto('/');
  await page.click('#mouse');
  await page.click('#counter');
  await expect(page.locator('#count')).toHaveText('1');
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => (window as any).__scene)).toBe(1);
});

test('try page: hands scroll a same-origin sample page inside the frame', async () => {
  const { browser, page } = await camPage('palm-scroll');
  try {
    await page.goto('/try.html?sample=article&hands&delegate=CPU');
    const frame = page.frameLocator('#frame');
    await expect(frame.locator('h1')).toHaveText('How holograms actually work');
    await expect.poll(() => page.evaluate(() => (document.getElementById('frame') as HTMLIFrameElement).contentWindow!.scrollY), { timeout: 60_000 }).toBeGreaterThan(100);
  } finally {
    await browser.close();
  }
});

test('bookmarklet: injects HoloHand into a page that has none', async () => {
  const { browser, page } = await camPage('palm-scroll');
  try {
    await page.goto('/try.html');
    const href = await page.getAttribute('#bookmarklet', 'href');
    expect(href).toMatch(/^javascript:/);
    await page.goto('/sandbox/article.html');
    expect(await page.evaluate(() => 'HoloHand' in window)).toBe(false);
    await page.evaluate((code) => (0, eval)(code), decodeURIComponent(href!.slice('javascript:'.length)));
    await page.waitForFunction(() => (window as any).HoloHand?.getState().status === 'running', null, { timeout: 90_000 });
    await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 60_000 }).toBeGreaterThan(100);
  } finally {
    await browser.close();
  }
});

test('demo: Settings turns gesture sounds on and off and remembers it', async ({ browser }) => {
  const page = await (await browser.newContext({ permissions: [] })).newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.click('#mouse');
  await page.click('#settings');
  await expect(page.locator('#settings-panel')).toBeVisible();
  // Off by default, so a first visit in an office makes no noise.
  await expect(page.locator('#sfx-on')).not.toBeChecked();
  await page.click('.switch');
  await expect(page.locator('#sfx-on')).toBeChecked();
  // Once on, there is an audio track ready for Record clip.
  expect(await page.evaluate(() => ({ muted: (window as any).__sfx.muted, tracks: (window as any).__sfx.stream().getAudioTracks().length }))).toEqual({ muted: false, tracks: 1 });
  await page.click('#sfx-test');
  await page.keyboard.press('Escape');
  await expect(page.locator('#settings-panel')).toBeHidden();
  await page.reload();
  await expect(page.locator('#sfx-on')).toBeChecked();
  expect(errors).toEqual([]);
});
