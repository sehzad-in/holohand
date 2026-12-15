/** Lazy-loads MediaPipe's FaceLandmarker from the app's own bundled assets (GPU first, CPU fallback). */
import type { FaceInput } from './head';

export interface FaceTracker {
  delegate: 'GPU' | 'CPU';
  detect(src: unknown, t: number): FaceInput | null;
  close(): void;
}

export async function loadFaceTracker(assetsBase: string, delegate?: 'GPU' | 'CPU'): Promise<FaceTracker> {
  const base = assetsBase.replace(/\/?$/, '/');
  const vision = await import(/* @vite-ignore */ new URL(base + 'vision_bundle.mjs', location.href).href);
  const fileset = await vision.FilesetResolver.forVisionTasks(new URL(base + 'wasm', location.href).href);
  const make = (d: 'GPU' | 'CPU') => vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: new URL(base + 'face_landmarker.task', location.href).href, delegate: d },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  let d: 'GPU' | 'CPU' = delegate || 'GPU';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let fl: any;
  try { fl = await make(d); } catch { d = 'CPU'; fl = await make(d); }
  let checked = d === 'CPU';
  const t: FaceTracker = {
    delegate: d,
    detect(src, ts) {
      let res;
      try { res = fl.detectForVideo(src, ts); checked = true; } catch (e) {
        if (checked) throw e;
        checked = true;
        fl.close();
        t.delegate = 'CPU';
        make('CPU').then((f: typeof fl) => (fl = f));
        return null;
      }
      const lm = res.faceLandmarks?.[0];
      if (!lm) return null;
      const blend: Record<string, number> = {};
      for (const c of res.faceBlendshapes?.[0]?.categories || []) blend[c.categoryName] = c.score;
      return { landmarks: lm, blend };
    },
    close: () => fl.close(),
  };
  return t;
}
