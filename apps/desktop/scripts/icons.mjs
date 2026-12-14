// Legacy: renders the old ring icons. The app now ships the brand icons from brand/icons (PR 4); kept for reference only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'build/assets');
const { chromium } = createRequire(path.join(root, '../../package.json'))('@playwright/test');

const foil = `<defs><linearGradient id="f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8ff5e1"/><stop offset=".35" stop-color="#9db2ff"/><stop offset=".7" stop-color="#e59cff"/><stop offset="1" stop-color="#ffc27a"/></linearGradient>
<radialGradient id="bg" cx=".3" cy=".2" r="1"><stop offset="0" stop-color="#2a1c40"/><stop offset="1" stop-color="#0b0612"/></radialGradient></defs>`;
const app = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${foil}<rect x="16" y="16" width="480" height="480" rx="112" fill="url(#bg)"/>
<circle cx="256" cy="256" r="148" fill="none" stroke="url(#f)" stroke-width="38"/><circle cx="256" cy="256" r="52" fill="#e59cff"/>
<circle cx="256" cy="256" r="148" fill="none" stroke="url(#f)" stroke-width="10" opacity=".5" filter="blur(18px)"/></svg>`;
const tray = (on) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${foil}<circle cx="16" cy="16" r="11" fill="none" stroke="${on ? 'url(#f)' : '#9a94ae'}" stroke-width="4"/><circle cx="16" cy="16" r="4.2" fill="${on ? '#e59cff' : '#9a94ae'}"/></svg>`;

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage();
async function png(svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
fs.writeFileSync(path.join(out, 'icon.png'), await png(app, 512));
fs.writeFileSync(path.join(out, 'tray.png'), await png(tray(true), 32));
fs.writeFileSync(path.join(out, 'tray@2x.png'), await png(tray(true), 64));
fs.writeFileSync(path.join(out, 'tray-off.png'), await png(tray(false), 32));
fs.writeFileSync(path.join(out, 'tray-off@2x.png'), await png(tray(false), 64));
const sizes = [16, 24, 32, 48, 64, 128, 256];
const imgs = [];
for (const s of sizes) imgs.push(await png(app, s));
await browser.close();
// ICO with embedded PNGs (supported since Windows Vista).
const head = Buffer.alloc(6 + 16 * imgs.length);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(imgs.length, 4);
let off = head.length;
imgs.forEach((b, i) => {
  const s = sizes[i], e = 6 + 16 * i;
  head.writeUInt8(s >= 256 ? 0 : s, e); head.writeUInt8(s >= 256 ? 0 : s, e + 1);
  head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(b.length, e + 8); head.writeUInt32LE(off, e + 12);
  off += b.length;
});
fs.writeFileSync(path.join(root, 'build/icon.ico'), Buffer.concat([head, ...imgs]));
fs.copyFileSync(path.join(out, 'icon.png'), path.join(root, 'build/icon.png'));
console.log('icons written');
