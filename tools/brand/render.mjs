// Render brand SVG/HTML sources to PNG. Usage: node tools/brand/render.mjs [--social <dir>]
import { createRequire } from 'module';
import { readFileSync, mkdirSync, existsSync } from 'fs';
import { resolve, dirname, join } from 'path';
import { fileURLToPath } from 'url';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const B = join(ROOT, 'brand');
const socialDir = process.argv.includes('--social') ? resolve(process.argv[process.argv.indexOf('--social') + 1]) : null;

const browser = await chromium.launch();
async function svgToPng(svgPath, out, w, h = w) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const svg = readFileSync(svgPath, 'utf8').replace('<svg ', '<svg preserveAspectRatio="xMidYMid meet" style="display:block;width:100vw;height:100vh" ');
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  mkdirSync(dirname(out), { recursive: true });
  await page.screenshot({ path: out, omitBackground: true });
  await page.close();
}
async function htmlToPng(htmlPath, out, w, h, scale = 1) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  await page.goto('file://' + htmlPath);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  mkdirSync(dirname(out), { recursive: true });
  await page.screenshot({ path: out });
  await page.close();
}
function aspect(svgPath) {
  const m = readFileSync(svgPath, 'utf8').match(/viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/);
  return +m[3] / +m[4];
}
const jobs = [];
// logo marks: square
for (const n of ['mark', 'mark-on-light', 'mark-white', 'mark-black'])
  for (const s of [256, 512, 1024]) jobs.push(() => svgToPng(`${B}/logo/${n}.svg`, `${B}/logo/png/${n}-${s}.png`, s));
// lockups and wordmarks: fixed height
for (const n of ['lockup', 'lockup-on-light', 'lockup-white', 'lockup-black', 'wordmark-pearl', 'wordmark-ink', 'lockup-stacked', 'lockup-stacked-on-light']) {
  const a = aspect(`${B}/logo/${n}.svg`);
  const h = n.includes('stacked') ? 640 : 240;
  jobs.push(() => svgToPng(`${B}/logo/${n}.svg`, `${B}/logo/png/${n}.png`, Math.round(h * a), h));
}
// app icon: large sizes use the glow tile, 16-48 the simplified tile
for (const s of [64, 128, 180, 192, 256, 512, 1024]) jobs.push(() => svgToPng(`${B}/icons/app-icon.svg`, `${B}/icons/png/app-icon-${s}.png`, s));
for (const s of [16, 20, 24, 32, 40, 48]) jobs.push(() => svgToPng(`${B}/icons/app-icon-small.svg`, `${B}/icons/png/app-icon-${s}.png`, s));
for (const n of ['tray-white', 'tray-black', 'tray-active', 'tray-active-black'])
  for (const s of [16, 20, 24, 32, 48, 64]) jobs.push(() => svgToPng(`${B}/icons/${n}.svg`, `${B}/icons/png/${n}-${s}.png`, s));
// heroes
const man = JSON.parse(readFileSync(`${B}/.src/manifest.json`, 'utf8'));
for (const [n, [w, h]] of Object.entries(man.pages)) jobs.push(() => htmlToPng(`${B}/.src/${n}.html`, `${B}/media/${n}.png`, w, h, n === 'readme-hero' ? 2 : 1));
if (socialDir) for (const [n, [w, h]] of Object.entries(man.social)) jobs.push(() => htmlToPng(`${B}/.src/social/${n}.html`, `${socialDir}/${n}.png`, w, h));

const N = 6; let i = 0;
await Promise.all(Array.from({ length: N }, async () => { while (i < jobs.length) await jobs[i++](); }));
await browser.close();
console.log(`rendered ${jobs.length} files`);
