// Self-hosts MediaPipe (WASM + hand model) inside the app so it works fully offline.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MP = path.join(root, 'node_modules/@mediapipe/tasks-vision');
const OUT = path.join(root, 'build/renderer-public/mediapipe');
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const FACE_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

fs.mkdirSync(path.join(OUT, 'wasm'), { recursive: true });
for (const f of ['vision_bundle.mjs', 'LICENSE', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm']) {
  const src = path.join(MP, f), dst = path.join(OUT, f);
  if (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(src).size) fs.copyFileSync(src, dst);
}
// Hand model, and the face model for hands-free head control.
for (const [name, url] of [['hand_landmarker.task', MODEL_URL], ['face_landmarker.task', FACE_URL]]) {
  const model = path.join(OUT, name);
  if (fs.existsSync(model)) continue;
  const cache = path.join(process.env.HOLOHAND_CACHE || path.join(os.homedir(), '.cache/holohand'), name);
  if (!fs.existsSync(cache)) {
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    console.log(`Downloading ${name}…`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Model download failed: ${res.status}`);
    fs.writeFileSync(cache, Buffer.from(await res.arrayBuffer()));
  }
  fs.copyFileSync(cache, model);
}
console.log('MediaPipe assets ready');
