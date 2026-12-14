import { test, expect, type Page } from '@playwright/test';
import { camPage, HOOKS } from './fake-cam';

// Each gesture runs real MediaPipe on its own scripted synthetic-hand webcam video,
// and we assert on the page's OWN listeners (pointer, wheel, keyboard), i.e. zero-code integration.
async function open(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(HOOKS);
  await page.goto('/e2e/pages/gestures.html');
  await page.waitForFunction(() => (window as any).__events.some((e: any) => e.type === 'handfound'), null, { timeout: 90_000 });
  return errors;
}
const s = (page: Page) => page.evaluate(() => ({ ...(window as any).__s, scrollY: window.scrollY, clicks: (window as any).__clicks.length }));

test('pinch-drag: drags an element with plain pointer events', async () => {
  const { browser, page } = await camPage('pinch-drag');
  try {
    const errors = await open(page);
    await expect.poll(async () => (await s(page)).dragDx, { timeout: 30_000 }).toBeGreaterThan(150);
    expect((await s(page)).pointerdowns).toBeGreaterThan(0);
    expect(errors).toEqual([]);  } finally {
    await browser.close();
  }
});

test('palm-scroll: open palm scrolls the document', async () => {
  const { browser, page } = await camPage('palm-scroll');
  try {
    const errors = await open(page);
    await expect.poll(async () => (await s(page)).scrollY, { timeout: 30_000 }).toBeGreaterThan(150);
    expect((await s(page)).wheel).toBeGreaterThan(0); // apps listening to wheel see it too
    expect((await s(page)).clicks).toBe(0);
    expect(errors).toEqual([]);  } finally {
    await browser.close();
  }
});

test('swipe: a flick becomes an ArrowRight key press', async () => {
  const { browser, page } = await camPage('swipe');
  try {
    const errors = await open(page);
    await expect.poll(async () => (await s(page)).keys, { timeout: 30_000 }).toContain('ArrowRight');
    const st = await s(page);
    expect(st.keys).not.toContain('ArrowLeft'); // the return stroke is ignored
    expect(errors).toEqual([]);  } finally {
    await browser.close();
  }
});

test('fist: fist fires holohand:fist and never clicks', async () => {
  const { browser, page } = await camPage('fist');
  try {
    const errors = await open(page);
    await expect.poll(async () => (await s(page)).fists, { timeout: 30_000 }).toBeGreaterThan(0);
    expect((await s(page)).clicks).toBe(0);
    expect(errors).toEqual([]);  } finally {
    await browser.close();
  }
});

test('two-hand: stretching two pinching hands zooms via ctrl+wheel', async () => {
  const { browser, page } = await camPage('two-hand');
  try {
    const errors = await open(page);
    await expect.poll(async () => (await s(page)).zoom, { timeout: 30_000 }).toBeGreaterThan(1.3);
    const ev = await page.evaluate(() => (window as any).__events.filter((e: any) => e.type === 'twohandstart').length);
    expect(ev).toBeGreaterThan(0);
    expect(errors).toEqual([]);  } finally {
    await browser.close();
  }
});

test('right-click: thumb + middle fires contextmenu, never a left click', async () => {
  const { browser, page } = await camPage('right-click');
  try {
    await page.addInitScript(() => {
      (window as any).__ctx = 0;
      addEventListener('contextmenu', (e) => { (window as any).__ctx++; e.preventDefault(); }, true);
    });
    const errors = await open(page);
    await expect.poll(() => page.evaluate(() => (window as any).__ctx), { timeout: 30_000 }).toBeGreaterThan(0);
    expect((await s(page)).clicks).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test('pinky zoom: thumb + pinky and raise the hand zooms in via ctrl+wheel', async () => {
  const { browser, page } = await camPage('pinky-zoom');
  try {
    const errors = await open(page);
    await expect.poll(async () => (await s(page)).zoom, { timeout: 30_000 }).toBeGreaterThan(1.3);
    expect((await s(page)).clicks).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});
