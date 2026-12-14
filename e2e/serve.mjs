// Tiny zero-dependency static server for e2e tests and fixture generation.
// Routes: /holohand.js -> library build, /mediapipe/* -> self-hosted MediaPipe assets,
// /node_modules/* and /e2e/* from the repo, everything else from apps/demo/dist.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.task': 'application/octet-stream', '.map': 'application/json', '.webm': 'video/webm', '.mp4': 'video/mp4', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

function resolve(url) {
  const p = decodeURIComponent(url.split('?')[0]);
  if (p === '/holohand.js' || p === '/holohand.js.map') return path.join(ROOT, 'packages/holohand/dist', p);
  if (p.startsWith('/mediapipe/')) return path.join(ROOT, 'apps/demo/public', p);
  if (p.startsWith('/node_modules/') || p.startsWith('/e2e/') || p.startsWith('/packages/')) return path.join(ROOT, p);
  const dist = path.join(ROOT, 'apps/demo/dist', p);
  if (fs.existsSync(dist) && fs.statSync(dist).isDirectory()) return path.join(dist, 'index.html');
  if (fs.existsSync(dist)) return dist;
  if (fs.existsSync(dist + '.html')) return dist + '.html';
  return dist;
}

export function serve(port = 0) {
  const server = http.createServer((req, res) => {
    const file = resolve(req.url || '/');
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain' }).end('not found: ' + req.url); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(data);
    });
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173);
  serve(port).then(() => console.log(`HoloHand e2e server on http://127.0.0.1:${port}`));
}
