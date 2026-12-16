// Pass A for the desktop hero film: render the synthetic hand for every camera frame (30 fps, like the app's
// "balanced" capture) and track it with REAL MediaPipe HandLandmarker. Writes landmarks + small camera frames.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { serve } from '../../e2e/serve.mjs';
import { timelines } from '../../e2e/synthetic/timelines.mjs';

export async function track(ROOT, CACHE, CAM_FPS) {
  const tl = timelines.desktopreel;
  const out = path.join(CACHE, 'landmarks.json');
  fs.mkdirSync(path.join(CACHE, 'cam'), { recursive: true });
  const server = await serve(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  await page.goto(`${base}/e2e/synthetic/render.html`);
  await page.waitForFunction(() => window.ready);
  await page.evaluate(async () => {
    const vision = await import('/mediapipe/vision_bundle.mjs');
    const fileset = await vision.FilesetResolver.forVisionTasks(new URL('/mediapipe/wasm', location.href).href);
    window.hl = await vision.HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: new URL('/mediapipe/hand_landmarker.task', location.href).href, delegate: 'CPU' },
      runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    const small = Object.assign(document.createElement('canvas'), { width: 320, height: 240 });
    window.track = (poses, ts) => {
      window.renderPoses(poses);
      const c = document.getElementById('c');
      const r = window.hl.detectForVideo(c, ts);
      small.getContext('2d').drawImage(c, 0, 0, 320, 240);
      return { r: { landmarks: r.landmarks, handedness: r.handedness || r.handednesses }, jpg: small.toDataURL('image/jpeg', 0.85) };
    };
  });
  const n = Math.round(tl.duration * CAM_FPS);
  const frames = [];
  for (let i = 0; i < n; i++) {
    const { r, jpg } = await page.evaluate(([poses, ts]) => window.track(poses, ts), [tl.at(i / CAM_FPS), Math.round((i * 1000) / CAM_FPS) + 1]);
    frames.push(r);
    fs.writeFileSync(path.join(CACHE, 'cam', `${String(i).padStart(5, '0')}.jpg`), Buffer.from(jpg.split(',')[1], 'base64'));
    if (i % 60 === 0) console.log(`track: ${i}/${n}`);
  }
  fs.writeFileSync(out, JSON.stringify(frames));
  await browser.close();
  server.close();
  console.log(`track: ${frames.filter((f) => f.landmarks.length).length}/${n} frames with a hand`);
  return frames;
}
