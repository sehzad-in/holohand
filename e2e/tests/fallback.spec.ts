import { test, expect } from '@playwright/test';

// No fake camera here: the explainer, the "Not now" path and the keyboard toggle must all leave
// the page fully usable with mouse and keyboard.
test('camera explainer: declining keeps mouse + keyboard working', async ({ browser }) => {
  const page = await (await browser.newContext({ permissions: [] })).newPage();
  await page.goto('/e2e/pages/fallback.html');
  const dialog = page.locator('holohand-overlay').locator('[role=dialog]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('video never leaves this browser');
  await expect(page.locator('holohand-overlay').locator('.ok')).toBeFocused();
  await page.locator('holohand-overlay').locator('.no').click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).HoloHand.getState().status)).toBe('fallback');
  await expect(page.locator('holohand-overlay').locator('.ts')).toContainText('mouse and keyboard work');
  await page.click('#target');
  await expect(page.locator('#target')).toContainText('CLICKED');
});

test('camera explainer: Escape declines', async ({ browser }) => {
  const page = await (await browser.newContext({ permissions: [] })).newPage();
  await page.goto('/e2e/pages/fallback.html');
  await expect(page.locator('holohand-overlay').locator('[role=dialog]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => (window as any).HoloHand.getState().status)).toBe('fallback');
});

test('denied camera falls back gracefully and Alt+H retries', async ({ browser }) => {
  const ctx = await browser.newContext({ permissions: [] });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
  });
  await page.goto('/e2e/pages/fallback.html?noexplainer');
  await expect.poll(() => page.evaluate(() => (window as any).HoloHand.getState().status)).toBe('fallback');
  await expect(page.locator('holohand-overlay').locator('.ts')).toContainText('Camera blocked');
  await page.keyboard.press('Alt+KeyH');
  await expect.poll(() => page.evaluate(() => (window as any).__statuses)).toContain('loading');
  await expect.poll(() => page.evaluate(() => (window as any).HoloHand.getState().status)).toBe('fallback');
  await ctx.close();
});

test('respects prefers-reduced-motion (no trail canvas)', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('/e2e/pages/fallback.html?nocamera');
  await expect.poll(() => page.evaluate(() => (window as any).HoloHand.getState().status)).toBe('running');
  expect(await page.locator('holohand-overlay').locator('canvas.t').count()).toBe(0);
  await ctx.close();
});
