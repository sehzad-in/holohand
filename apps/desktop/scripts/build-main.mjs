// Bundles the Electron main + preload processes (koffi and electron stay external).
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const common = { bundle: true, platform: 'node', target: 'node22', format: 'cjs', sourcemap: true, external: ['electron', 'koffi'], logLevel: 'warning' };
await build({ ...common, entryPoints: [path.join(root, 'src/main/main.ts')], outfile: path.join(root, 'out/main/main.cjs') });
await build({ ...common, entryPoints: [path.join(root, 'src/preload/preload.ts')], outfile: path.join(root, 'out/preload/preload.cjs') });
fs.cpSync(path.join(root, 'build/assets'), path.join(root, 'out/assets'), { recursive: true });
console.log('main + preload built');
