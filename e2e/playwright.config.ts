import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  // The camera tests race a looping fake-webcam video against MediaPipe running on a software GPU.
  // On shared CI runners the tracker sometimes drops to 1-2 fps for a while, and which test lands in
  // that window changes from run to run. One retry on CI only; a real regression fails both attempts.
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  globalSetup: './global-setup.mjs',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1280, height: 720 },
    trace: 'off',
    permissions: ['camera'],
  },
  webServer: {
    command: 'node e2e/serve.mjs',
    cwd: '..',
    url: 'http://127.0.0.1:4173/e2e/pages/click.html',
    reuseExistingServer: true,
    env: { PORT: '4173' },
  },
});
