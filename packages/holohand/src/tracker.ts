import type { HandInput } from './types';

export const MP_VERSION = '1.4.0';
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
export const DEFAULT_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export interface TrackerConfig {
  /** Base URL for self-hosted assets: expects `vision_bundle.mjs`, `wasm/` and `hand_landmarker.task` inside it. */
  assetsBase?: string;
  visionUrl?: string;
  wasmBase?: string;
  modelUrl?: string;
  numHands?: number;
  delegate?: 'GPU' | 'CPU';
}

export interface Tracker {
  delegate: 'GPU' | 'CPU';
  detect(video: HTMLVideoElement, t: number): HandInput[];
  close(): void;
}

const join = (base: string, p: string) => base.replace(/\/?$/, '/') + p;

/** Lazy-loads MediaPipe Tasks Vision and creates a HandLandmarker (GPU first, CPU fallback). */
export async function loadTracker(c: TrackerConfig): Promise<Tracker> {
  const base = c.assetsBase;
  const visionUrl = c.visionUrl || (base ? join(base, 'vision_bundle.mjs') : `${CDN}/vision_bundle.mjs`);
  const wasmBase = c.wasmBase || (base ? join(base, 'wasm') : `${CDN}/wasm`);
  const modelUrl = c.modelUrl || (base ? join(base, 'hand_landmarker.task') : DEFAULT_MODEL);
  const vision = await import(/* @vite-ignore */ new URL(visionUrl, location.href).href);
  const fileset = await vision.FilesetResolver.forVisionTasks(new URL(wasmBase, location.href).href);
  const make = (delegate: 'GPU' | 'CPU') =>
    vision.HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: new URL(modelUrl, location.href).href, delegate },
      runningMode: 'VIDEO',
      numHands: c.numHands ?? 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  let delegate: 'GPU' | 'CPU' = c.delegate || 'GPU';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let hl: any;
  try {
    hl = await make(delegate);
  } catch {
    delegate = 'CPU';
    hl = await make(delegate);
  }
  let checked = delegate === 'CPU';
  const t: Tracker = {
    delegate,
    detect(video, ts) {
      let res;
      try {
        res = hl.detectForVideo(video, ts);
        checked = true;
      } catch (e) {
        // Some GPUs create the GPU graph fine but fail on the first frame: rebuild on CPU once.
        if (checked) throw e;
        checked = true;
        hl.close();
        t.delegate = 'CPU';
        make('CPU').then((h: typeof hl) => (hl = h));
        return [];
      }
      return res.landmarks.map((landmarks: HandInput['landmarks'], i: number) => ({
        landmarks,
        handedness: res.handedness?.[i]?.[0]?.categoryName,
        score: res.handedness?.[i]?.[0]?.score,
      }));
    },
    close: () => hl.close(),
  };
  return t;
}

export type PerfMode = 'quality' | 'balanced' | 'low';
export const PERF: Record<PerfMode, { w: number; h: number; fps: number }> = {
  quality: { w: 640, h: 480, fps: 60 },
  balanced: { w: 640, h: 480, fps: 30 },
  // Low lowers the resolution, not the rate: a 15 fps cap made every gesture feel late.
  low: { w: 480, h: 360, fps: 30 },
};

export async function openCamera(video: HTMLVideoElement, mode: PerfMode): Promise<MediaStream> {
  const p = PERF[mode];
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: 'user', width: { ideal: p.w }, height: { ideal: p.h }, frameRate: { ideal: Math.max(p.fps, 30) } },
  });
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await video.play();
  return stream;
}
