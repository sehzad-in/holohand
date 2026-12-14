// Size budget for the script-tag build (own code only; MediaPipe is lazy-loaded separately).
import fs from 'node:fs';
import zlib from 'node:zlib';
const BUDGET = 30 * 1024;
const file = new URL('../dist/holohand.js', import.meta.url);
const buf = fs.readFileSync(file);
const gz = zlib.gzipSync(buf, { level: 9 }).length;
const br = zlib.brotliCompressSync(buf).length;
const kb = (n) => (n / 1024).toFixed(1) + ' KB';
console.log(`holohand.js  ${kb(buf.length)} minified · ${kb(gz)} gzip · ${kb(br)} brotli  (budget ${kb(BUDGET)} minified)`);
if (buf.length > BUDGET) { console.error('Over budget!'); process.exit(1); }
