import { test, expect } from '@playwright/test';
import { fakeCam, HOOKS } from './fake-cam';

test.use({ launchOptions: fakeCam('pinch-click') });

test('real MediaPipe on a fake webcam: pinch clicks the button under the cursor', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(HOOKS);
  await page.goto('/e2e/pages/click.html');

  // Camera + model come up and a hand is found in the synthetic video.
  await page.waitForFunction(() => (window as any).__events.some((e: any) => e.type === 'ready'), null, { timeout: 90_000 });
  await page.waitForFunction(() => (window as any).__events.some((e: any) => e.type === 'handfound'), null, { timeout: 30_000 });

  // The scripted pinch produces a real click on the target.
  await expect(page.locator('#target')).toContainText('CLICKED', { timeout: 30_000 });

  const { events, clicks, state } = await page.evaluate(() => ({ events: (window as any).__events, clicks: (window as any).__clicks, state: (window as any).HoloHand.getState() }));
  const types = events.map((e: any) => e.type);
  expect(types).toContain('pinchstart');
  expect(types).toContain('pinchend');
  expect(types).toContain('pinch');
  // Pinch-click must never leak onto other elements.
  expect(clicks.length).toBeGreaterThan(0);
  expect(clicks.every((c: any) => c.id === 'target')).toBe(true);
  // No drag should be triggered by a stationary pinch.
  expect(types).not.toContain('dragstart');
  expect(state.status).toBe('running');
  expect(errors).toEqual([]);
  console.log(`delegate=${state.delegate} fps=${state.fps} clicks=${clicks.length} cursor=(${Math.round(state.clientX)},${Math.round(state.clientY)})`);
});
