// Copies the script-tag build of holohand into the demo so /holohand.js is served for the bookmarklet and Try page.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(ROOT, 'packages/holohand/dist/holohand.js');
if (!fs.existsSync(src)) throw new Error('Build the library first: pnpm --filter holohand build');
for (const f of ['holohand.js', 'holohand.js.map']) fs.copyFileSync(path.join(ROOT, 'packages/holohand/dist', f), path.join(ROOT, 'apps/demo/public', f));
console.log('holohand.js copied to apps/demo/public');
