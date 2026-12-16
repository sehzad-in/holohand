/**
 * Runs the desktop app's own gesture pipeline (GestureEngine + DesktopMapper, v1 core settings) over tracked
 * landmarks, on a virtual clock, exactly like renderer/overlay.ts does: process() on each camera frame, animate()
 * (cursor easing + mapper.tick) on every 60 fps display frame. Returns what the app would do, frame by frame.
 */
import { GestureEngine, defaultEngineOptions } from '../../packages/holohand/src/engine';
import type { HandInput } from '../../packages/holohand/src/types';
import { DesktopMapper, engineOptions, pinchClosure, type EngineEvent } from '../../apps/desktop/src/renderer/mapper';
import { palmSample } from '../../apps/desktop/src/renderer/hand-gestures';
import { filterHands } from '../../apps/desktop/src/renderer/hands';
import { DEFAULT_SETTINGS, type InputAction } from '../../apps/desktop/src/shared/types';
import { coreSettings } from '../../apps/desktop/src/shared/core';

export interface FilmFrame {
  t: number;
  /** Displayed cursor (0..1 of the screen). */
  x: number;
  y: number;
  visible: boolean;
  fingers: number[];
  thr: number;
  dragging: boolean;
  scrolling: boolean;
  actions: InputAction[];
  cues: string[];
  cam: number;
  landmarks: { x: number; y: number }[] | null;
}

interface Tracked { landmarks: { x: number; y: number; z: number }[][]; handedness?: { categoryName: string; score: number }[][] }

export function simulate(frames: Tracked[], camFps: number, fps: number, screenAspect: number): FilmFrame[] {
  const settings = coreSettings({ ...DEFAULT_SETTINGS, onboarded: true });
  const engine = new GestureEngine({ ...defaultEngineOptions, ...(engineOptions(settings, defaultEngineOptions as never) as object) });
  (engine as unknown as { screenAspect: number }).screenAspect = screenAspect;
  engine.setOptions({ aspect: 4 / 3 } as never);
  const mapper = new DesktopMapper(settings);
  mapper.screenAspect = screenAspect;
  const cur = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, vx: 0, vy: 0, t: 0, visible: false };
  const out: FilmFrame[] = [];
  let lastCam = -1;
  let lastLm: { x: number; y: number }[] | null = null;
  const total = Math.floor((frames.length / camFps) * fps);
  for (let f = 0; f < total; f++) {
    const now = (f * 1000) / fps;
    const actions: InputAction[] = [], cues: string[] = [];
    const cam = Math.floor((f * camFps) / fps);
    if (cam !== lastCam && cam < frames.length) {
      lastCam = cam;
      const r = frames[cam];
      let hands: HandInput[] = r.landmarks.map((landmarks, i) => ({ landmarks, handedness: r.handedness?.[i]?.[0]?.categoryName, score: r.handedness?.[i]?.[0]?.score })) as HandInput[];
      hands = filterHands(hands, settings.hand);
      if (!hands.length) lastLm = null;
      lastLm = r.landmarks[0] ? r.landmarks[0].map((p) => ({ x: p.x, y: p.y })) : null;
      const t = (cam * 1000) / camFps + 1;
      const events = engine.update(hands, t) as unknown as EngineEvent[];
      const palm = hands.length ? palmSample(hands[0].landmarks, t, engine.o.aspect) : null;
      const st = engine.state as unknown as { fingers?: number[]; pinch?: number; threshold?: number };
      const closure = st.fingers ? pinchClosure(st.fingers, settings.gestures) : st.pinch || 0;
      if (events.some((e) => e.type === 'handfound')) {
        mapper.syncCursor(cur.x, cur.y);
        cur.tx = cur.x; cur.ty = cur.y; cur.vx = cur.vy = 0;
      }
      const thr = st.threshold ?? settings.pinchAt / 100;
      const m = mapper.map(events, t, palm, engine.state.pose === 'fist', closure, thr);
      for (const e of events) {
        if (e.type === 'handfound') cur.visible = true;
        if (e.type === 'handlost') cur.visible = false;
      }
      if (engine.state.hands > 0) cur.visible = true;
      for (const a of m.actions) {
        if (a.t === 'move') {
          const dt = Math.max(16, now - cur.t);
          cur.vx = cur.vx * 0.5 + ((a.x - cur.tx) / dt) * 0.5;
          cur.vy = cur.vy * 0.5 + ((a.y - cur.ty) / dt) * 0.5;
          cur.t = now; cur.tx = a.x; cur.ty = a.y;
          continue;
        }
        if (a.t === 'click' || a.t === 'down') { cur.x = cur.tx; cur.y = cur.ty; }
        actions.push(a);
      }
      cues.push(...m.cues);
    }
    // animate(): same easing and lead as overlay.ts.
    if (cur.visible) {
      const dt = 1000 / fps;
      const k = 1 - Math.exp(-dt / 30);
      const st = engine.state as unknown as { pinching?: boolean; pinch?: number };
      const calm = mapper.pointer.frozen || mapper.pointer.speed < 0.25 || (st.pinch ?? 0) > 0.45;
      const lead = st.pinching || mapper.fist.active || calm ? 0 : Math.min(16, Math.max(0, now - cur.t));
      const tx = Math.min(1, Math.max(0, cur.tx + cur.vx * lead)), ty = Math.min(1, Math.max(0, cur.ty + cur.vy * lead));
      cur.x += (tx - cur.x) * k;
      cur.y += (ty - cur.y) * k;
      actions.push(...mapper.tick(now));
    }
    const s = engine.state as unknown as { fingers?: number[]; pinch: number; threshold?: number; dragging?: boolean };
    out.push({
      t: now, x: cur.x, y: cur.y, visible: cur.visible,
      fingers: cur.visible ? s.fingers || [s.pinch || 0, 0, 0, 0] : [0, 0, 0, 0],
      thr: s.threshold ?? 0.85, dragging: !!s.dragging, scrolling: mapper.fist.active || mapper.fist.gliding,
      actions, cues, cam: Math.min(cam, frames.length - 1), landmarks: lastLm,
    });
  }
  return out;
}
