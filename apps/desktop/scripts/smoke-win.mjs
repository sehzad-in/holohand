// Windows smoke test for the real SendInput backend: moves the OS cursor and reads it back.
// Run on a Windows machine with a desktop session: node scripts/smoke-win.mjs
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(os.tmpdir(), 'hh-input-win.cjs');
await build({ entryPoints: [path.join(root, 'src/main/input-win.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'warning' });
const require = createRequire(path.join(root, 'package.json'));
const koffi = require('koffi');
const { createWindowsBackend } = require(out);
const b = createWindowsBackend(koffi);
const user32 = koffi.load('user32.dll');
const POINT = koffi.struct('HH_POINT', { x: 'int32', y: 'int32' });
const GetCursorPos = user32.func('__stdcall', 'GetCursorPos', 'bool', [koffi.out(koffi.pointer(POINT))]);
const GSM = user32.func('__stdcall', 'GetSystemMetrics', 'int32', ['int32']);
const [vx, vy, vw, vh] = [76, 77, 78, 79].map((i) => GSM(i));
console.log('virtual desktop', { vx, vy, vw, vh });
let bad = 0;
for (const [fx, fy] of [[0.25, 0.25], [0.5, 0.5], [0.8, 0.7]]) {
  const x = Math.round(vx + fx * (vw - 1)), y = Math.round(vy + fy * (vh - 1));
  b.moveTo(x, y);
  await new Promise((r) => setTimeout(r, 60));
  const p = {};
  GetCursorPos(p);
  const ok = Math.abs(p.x - x) <= 2 && Math.abs(p.y - y) <= 2;
  if (!ok) bad++;
  console.log(`moveTo(${x}, ${y}) → cursor at (${p.x}, ${p.y}) ${ok ? 'OK' : 'MISMATCH'}`);
}
// These must not throw (results depend on what is under the cursor).
b.wheel(0, 120); b.wheel(0, -120); b.keys(['shift']); b.zoom(0);
// Window-button lookup must not throw (its result depends on what is on screen).
console.log('caption buttons under the cursor:', JSON.stringify(b.targets(Math.round(vx + 0.8 * (vw - 1)), Math.round(vy + 0.7 * (vh - 1)))));
const fg = b.foregroundApp();
console.log('foreground app:', JSON.stringify(fg));
if (typeof fg !== 'string') bad++;
console.log('INPUT struct size', koffi.sizeof('HH_INPUT'), '(expected 40 on x64)');
if (koffi.sizeof('HH_INPUT') !== 40) bad++;
process.exit(bad ? 1 : 0);
