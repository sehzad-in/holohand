// Social card (1200x630): the real demo intro, rendered at 2x, with the buttons hidden.
// Usage: pnpm build && node tools/make-og.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { serve } from '../e2e/serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.addStyleTag({ content: `
  .intro .cta, .intro .fine, .actions { display: none !important; }
  .intro { padding-left: 72px !important; }
  .intro h1 { font-size: 86px !important; margin-bottom: 26px !important; }
  .intro .lede { font-size: 23px !important; max-width: 27ch !important; margin: 0 !important; }
  .bar { padding: 30px 72px !important; }` });
await page.waitForTimeout(3500);
const out = path.join(ROOT, 'apps/demo/public/og.png');
await page.screenshot({ path: out });
fs.copyFileSync(out, path.join(ROOT, 'docs/media/og.png'));
await browser.close();
server.close();
console.log(`og.png ${Math.round(fs.statSync(out).size / 1024)} KB`);
