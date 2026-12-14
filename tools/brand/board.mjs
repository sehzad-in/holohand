// Render brand/.src/board.html to brand/media/brand-board.png (full page).
import { createRequire } from 'module';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 2400, height: 1000 } });
await p.goto('file://' + ROOT + '/brand/.src/board.html');
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(300);
await p.screenshot({ path: ROOT + '/brand/media/brand-board.jpg', fullPage: true, type: 'jpeg', quality: 88 });
await b.close();
console.log('brand-board.jpg');
