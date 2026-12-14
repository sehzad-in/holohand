import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CACHE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.cache');

/** Chromium launch options that replace the webcam with a scripted synthetic-hand video. */
export function fakeCam(video: string) {
  return {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${path.join(CACHE, `${video}.y4m`)}`,
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--autoplay-policy=no-user-gesture-required',
    ],
  };
}

export const HOOKS = `
  window.__events = [];
  window.__clicks = [];
  for (const t of ['ready','fallback','error','handfound','handlost','pinchstart','pinchend','pinch','dragstart','dragend','swipe','scroll','fist','fistend','openpalm','twohandstart','twohand','twohandend','pose'])
    document.addEventListener('holohand:' + t, (e) => window.__events.push({ type: t, ...e.detail, t: performance.now() }));
  document.addEventListener('click', (e) => window.__clicks.push({ id: e.target.id || e.target.tagName, x: e.clientX, y: e.clientY }), true);
`;
