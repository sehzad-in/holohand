import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GestureEngine, defaultEngineOptions } from 'holohand/engine';
import { MODES, applyMode } from '../src/shared/modes';
import { coreSettings } from '../src/shared/core';
import { PeakCounter, calibrate } from '../src/shared/calibrate';
import { SHORTCUT_BY_ID } from '../src/shared/shortcuts';
import { Dwell, Pointer, RestGuard, type PointerFrame, type PointerTuning } from '../src/renderer/pointer';
import { DesktopMapper, engineOptions, pinchClosure, type EngineEvent } from '../src/renderer/mapper';
import { palmSample, type HandSample } from '../src/renderer/hand-gestures';
import { DEFAULT_SETTINGS, mergeSettings, type InputAction, type PointerMode, type Settings } from '../src/shared/types';

const tune = (mode: PointerMode, extra: Partial<PointerTuning> = {}): PointerTuning => ({ mode, gain: 1, steadyR: 0.005, aspect: 16 / 9, ...extra });
const frame = (t: number, x: number, y: number, extra: Partial<PointerFrame> = {}): PointerFrame => ({ t, x, y, closure: 0.1, thr: 0.85, hold: false, dragging: false, ...extra });
/** Deterministic pseudo-random tremor. */
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;

describe('Pointer steadiness', () => {
  for (const mode of ['direct', 'precise'] as const) {
    it(`${mode}: a hand holding still with tremor keeps the cursor still`, () => {
      const p = new Pointer(), r = rng(7);
      const outs: { x: number; y: number }[] = [];
      for (let i = 0; i < 90; i++) outs.push(p.update(frame(i * 33, 0.5 + r() * 0.006, 0.5 + r() * 0.006), tune(mode)));
      const tail = outs.slice(30);
      const span = Math.max(...tail.map((o) => o.x)) - Math.min(...tail.map((o) => o.x));
      expect(span).toBeLessThan(0.002); // ±0.3 % tremor in, almost nothing out
    });
    it(`${mode}: a real move passes straight through the dead zone`, () => {
      const p = new Pointer();
      for (let i = 0; i < 10; i++) p.update(frame(i * 33, 0.3, 0.5), tune(mode));
      let o = { x: 0, y: 0 };
      for (let i = 0; i < 15; i++) o = p.update(frame(330 + i * 33, 0.3 + (i + 1) * 0.02, 0.5), tune(mode));
      expect(o.x).toBeGreaterThan(0.45); // hand moved 0.3; precise slow-ish move still covers a good half
    });
  }
});

describe('pinch-onset freeze', () => {
  it('fingers snapping shut freeze the cursor and the click lands where it was before', () => {
    const p = new Pointer();
    for (let i = 0; i < 20; i++) p.update(frame(i * 33, 0.4, 0.4), tune('direct'));
    const before = { ...p.out };
    // A quick pinch: closure 0.2 → 0.95 in ~170 ms, and the hand dips 3 % of the screen while doing it.
    let maxMove = 0;
    for (let i = 1; i <= 6; i++) {
      const o = p.update(frame(660 + i * 33, 0.4, 0.4 + i * 0.005, { closure: 0.2 + i * 0.125 }), tune('direct'));
      maxMove = Math.max(maxMove, Math.hypot(o.x - before.x, o.y - before.y));
    }
    // Direct mode only freezes briefly (no pre-pinch damping): the cursor may dip a little, the click must not.
    expect(maxMove).toBeLessThan(0.02);
    const at = p.pressPoint(660 + 6 * 33);
    expect(Math.hypot(at.x - before.x, at.y - before.y)).toBeLessThan(0.003);
  });

  it('precise mode also damps the closing, so the cursor barely moves', () => {
    const p = new Pointer();
    for (let i = 0; i < 20; i++) p.update(frame(i * 33, 0.4, 0.4), tune('precise'));
    const before = { ...p.out };
    let maxMove = 0;
    for (let i = 1; i <= 6; i++) {
      const o = p.update(frame(660 + i * 33, 0.4, 0.4 + i * 0.005, { closure: 0.2 + i * 0.125 }), tune('precise'));
      maxMove = Math.max(maxMove, Math.hypot(o.x - before.x, o.y - before.y));
    }
    expect(maxMove).toBeLessThan(0.006);
  });

  it('direct mode: a freeze lets go fast and the cursor is back on the hand within ~0.3 s', () => {
    const p = new Pointer();
    for (let i = 0; i < 10; i++) p.update(frame(i * 33, 0.5, 0.5), tune('direct'));
    // Fingers start closing fast (freeze), then the user changes their mind and moves on.
    for (let i = 1; i <= 3; i++) p.update(frame(330 + i * 33, 0.5 + i * 0.01, 0.5, { closure: 0.2 + i * 0.2 }), tune('direct'));
    let o = p.out;
    for (let i = 1; i <= 10; i++) o = p.update(frame(429 + i * 33, 0.53 + i * 0.01, 0.5, { closure: 0.3 }), tune('direct'));
    expect(Math.abs(o.x - 0.63)).toBeLessThan(0.01);
  });

  it('a relaxed hand slowly curling never freezes', () => {
    const p = new Pointer();
    let froze = false;
    for (let i = 0; i < 60; i++) { p.update(frame(i * 33, 0.4 + i * 0.002, 0.4, { closure: 0.05 + i * 0.01 }), tune('direct')); froze ||= p.frozen; }
    expect(froze).toBe(false);
  });

  it('a pinch that never completes lets go after a moment', () => {
    const p = new Pointer();
    for (let i = 0; i < 5; i++) p.update(frame(i * 33, 0.5, 0.5), tune('direct'));
    for (let i = 1; i <= 3; i++) p.update(frame(165 + i * 33, 0.5, 0.5, { closure: 0.2 + i * 0.15 }), tune('direct'));
    expect(p.frozen).toBe(true);
    for (let i = 0; i < 20; i++) p.update(frame(300 + i * 33, 0.5 + i * 0.01, 0.5, { closure: 0.65 }), tune('direct'));
    expect(p.frozen).toBe(false);
  });
});

describe('precise (mouse-like) mode', () => {
  const travel = (steps: number, dt: number) => {
    const p = new Pointer();
    for (let i = 0; i < 5; i++) p.update(frame(i * dt, 0.3, 0.5), tune('precise'));
    const x0 = p.out.x;
    for (let i = 1; i <= steps; i++) p.update(frame(5 * dt + i * dt, 0.3 + (0.3 * i) / steps, 0.5), tune('precise'));
    return p.out.x - x0;
  };
  it('slow moves are precise, fast moves go further', () => {
    const slow = travel(90, 33), fast = travel(8, 33);
    expect(fast).toBeGreaterThan(slow * 2);
    expect(slow).toBeLessThan(0.3 * 0.7);
  });
  it('lowering and raising the hand somewhere else does not move the cursor', () => {
    const p = new Pointer();
    for (let i = 0; i < 10; i++) p.update(frame(i * 33, 0.5, 0.5), tune('precise'));
    const at = { ...p.out };
    p.reacquire('precise');
    const o = p.update(frame(2000, 0.9, 0.1), tune('precise'));
    expect(o).toEqual(at);
  });
  it('direct mode re-anchors to the hand instead', () => {
    const p = new Pointer();
    for (let i = 0; i < 10; i++) p.update(frame(i * 33, 0.5, 0.5), tune('direct'));
    p.reacquire('direct');
    expect(p.update(frame(2000, 0.9, 0.1), tune('direct'))).toEqual({ x: 0.9, y: 0.1 });
  });
});

describe('direct mode catch-up', () => {
  it('after a hold the cursor glides back to the hand instead of jumping', () => {
    const p = new Pointer();
    for (let i = 0; i < 5; i++) p.update(frame(i * 33, 0.5, 0.5), tune('direct'));
    for (let i = 0; i < 10; i++) p.update(frame(165 + i * 33, 0.5, 0.5 + i * 0.01, { hold: true }), tune('direct'));
    expect(p.out.y).toBeCloseTo(0.5, 3);
    const first = p.update(frame(500, 0.5, 0.6), tune('direct'));
    expect(first.y).toBeLessThan(0.56); // no jump
    let o = first;
    for (let i = 1; i < 30; i++) o = p.update(frame(500 + i * 33, 0.5, 0.6), tune('direct'));
    expect(o.y).toBeGreaterThan(0.593);
  });
});

describe('rest guard', () => {
  it('a palm turned edge-on (typing, resting) is resting after a beat, and must face the camera again to wake', () => {
    const g = new RestGuard();
    g.found(0);
    expect(g.update(0, 0.95, 0.5)).toBe(false);
    expect(g.armed(100)).toBe(false); // just raised: moves the cursor, doesn't act yet
    expect(g.armed(300)).toBe(true);
    g.update(400, 0.2, 0.7);
    expect(g.update(500, 0.2, 0.7)).toBe(false);
    expect(g.update(580, 0.2, 0.7)).toBe(true);
    expect(g.update(600, 0.95, 0.7)).toBe(true);
    expect(g.update(830, 0.95, 0.7)).toBe(false);
    expect(g.armed(900)).toBe(false);
    expect(g.armed(1100)).toBe(true);
  });
  it('a raised hand pointing with the palm turned sideways is never resting (1.0.0 froze it)', () => {
    const g = new RestGuard();
    g.found(0);
    for (let t = 0; t <= 1000; t += 33) expect(g.update(t, 0.1, 0.4)).toBe(false);
    expect(g.armed(1000)).toBe(true);
  });
  it('a hand low in the picture (on the desk) is resting', () => {
    const g = new RestGuard();
    g.update(0, 0.95, 0.95);
    expect(g.update(200, 0.95, 0.95)).toBe(true);
  });
});

const ev = (type: string, extra: Record<string, unknown> = {}): EngineEvent => ({ type, x: 0.5, y: 0.5, ...extra });
const palm = (t: number, nz = 0.95, y = 0.5): HandSample => ({ t, x: 0.5, y, size: 0.15, aspect: 4 / 3, straight: 4, nx: 0, ny: Math.sqrt(1 - nz * nz), nz });

describe('mapper with the rest guard', () => {
  it('a resting hand that pinches never clicks', () => {
    const m = new DesktopMapper(DEFAULT_SETTINGS);
    const acts: InputAction[] = [];
    acts.push(...m.map([ev('handfound'), ev('move')], 0, palm(0, 0.2, 0.75)).actions);
    for (let t = 33; t < 400; t += 33) acts.push(...m.map([ev('move')], t, palm(t, 0.2, 0.75)).actions);
    acts.push(...m.map([ev('pinchstart'), ev('pinchend'), ev('pinch'), ev('move')], 400, palm(400, 0.2, 0.75)).actions);
    expect(acts.filter((a) => a.t === 'click')).toEqual([]);
  });
  it('the same pinch with the palm facing the camera clicks', () => {
    const m = new DesktopMapper(DEFAULT_SETTINGS);
    const acts: InputAction[] = [];
    acts.push(...m.map([ev('handfound'), ev('move')], 0, palm(0)).actions);
    for (let t = 33; t < 400; t += 33) acts.push(...m.map([ev('move')], t, palm(t)).actions);
    acts.push(...m.map([ev('pinchstart'), ev('pinchend'), ev('pinch'), ev('move')], 400, palm(400)).actions);
    expect(acts.filter((a) => a.t === 'click')).toEqual([{ t: 'click', b: 'left' }]);
  });
  it('can be turned off', () => {
    const m = new DesktopMapper(mergeSettings(DEFAULT_SETTINGS, { restGuard: false }));
    const acts = m.map([ev('handfound'), ev('pinchstart'), ev('pinchend'), ev('pinch'), ev('move')], 0, palm(0, 0.1)).actions;
    expect(acts.filter((a) => a.t === 'click')).toHaveLength(1);
  });
});

describe('double-click', () => {
  it('a second tap close by lands exactly on the first, so Windows pairs them', () => {
    const m = new DesktopMapper(mergeSettings(DEFAULT_SETTINGS, { restGuard: false, pointer: 'direct' }));
    const clicks: { x: number; y: number }[] = [];
    let last = { x: 0, y: 0 };
    const run = (events: EngineEvent[], t: number) => {
      for (const a of m.map(events, t, palm(t)).actions) { if (a.t === 'move') last = a; if (a.t === 'click') clicks.push(last); }
    };
    run([ev('handfound', { x: 0.5 })], 0);
    run([ev('pinchstart'), ev('pinchend'), ev('pinch'), ev('move')], 100);
    for (let t = 133; t < 300; t += 33) run([ev('move', { x: 0.5 + (t - 100) * 0.00004 })], t);
    run([ev('pinchstart'), ev('pinchend'), ev('pinch'), ev('move', { x: 0.508 })], 330);
    expect(clicks).toHaveLength(2);
    expect(clicks[1]).toEqual(clicks[0]);
  });
});

/** Replays a recorded MediaPipe landmark fixture through the real engine and mapper. */
function replay(name: string, patch: Partial<Settings>, every = 1, offset = 0) {
  const fx = JSON.parse(fs.readFileSync(new URL(`../../../packages/holohand/test/fixtures/${name}.json`, import.meta.url), 'utf8'));
  const s = mergeSettings(DEFAULT_SETTINGS, patch);
  const engine = new GestureEngine({ ...defaultEngineOptions, ...(engineOptions(s, defaultEngineOptions as never) as object), aspect: fx.aspect });
  const m = new DesktopMapper(s);
  const acts: (InputAction & { at: number })[] = [];
  for (const [i, f] of (fx.frames as { t: number; hands: { landmarks: never }[] }[]).entries()) {
    if (i % every !== offset) continue;
    const t = 1000 + f.t;
    const events = engine.update(f.hands, t) as unknown as EngineEvent[];
    const st = engine.state as unknown as { fingers: number[]; threshold: number };
    const p = f.hands.length ? palmSample(f.hands[0].landmarks, t, fx.aspect) : null;
    for (const a of m.map(events, t, p, engine.state.pose === 'fist', pinchClosure(st.fingers, s.gestures), st.threshold).actions) acts.push({ ...a, at: t });
  }
  return acts;
}

describe('recorded gestures through engine + mapper', () => {
  for (const pointer of ['direct', 'precise'] as const) {
    it(`${pointer}: a recorded pinch is exactly one left click, landing where the cursor rested`, () => {
      const a = replay('pinch-click', { pointer });
      const clicks = a.filter((x) => x.t === 'click');
      expect(clicks.map((c) => (c as { b: string }).b)).toEqual(['left']);
      const i = a.indexOf(clicks[0]);
      const at = a[i - 1] as { x: number; y: number };
      // Where was the cursor 300 ms before the click? The click must land within ~1 % of the screen of it.
      const t0 = clicks[0].at;
      const moves = a.filter((x) => x.t === 'move' && x.at < t0 - 250) as unknown as { x: number; y: number }[];
      const rest = moves[moves.length - 1];
      if (rest) expect(Math.hypot(at.x - rest.x, at.y - rest.y)).toBeLessThan(0.02);
    });
    it(`${pointer}: a recorded right click is one right click and no left click`, () => {
      const a = replay('right-click', { pointer });
      expect(a.filter((x) => x.t === 'click').map((c) => (c as { b: string }).b)).toEqual(['right']);
    });
    it(`${pointer}: closing and opening a recorded fist never clicks`, () => {
      const a = replay('fist', { pointer });
      expect(a.filter((x) => x.t === 'click' || x.t === 'down')).toEqual([]);
    });
    it(`${pointer}: the showreel replays with no stray right clicks and every button released`, () => {
      const a = replay('showreel', { pointer });
      const downs = a.filter((x) => x.t === 'down').length, ups = a.filter((x) => x.t === 'up').length;
      expect(downs).toBe(ups);
      expect(a.filter((x) => x.t === 'click' && (x as { b: string }).b === 'right').length).toBeLessThanOrEqual(1);
    });
  }
});

describe('recorded gestures on slow cameras (every 2nd to 4th frame, every phase)', () => {
  for (const every of [2, 3, 4]) for (let off = 0; off < every; off++) {
    it(`1/${every} rate, phase ${off}: a tap clicks once, a fist never clicks, a right click is never a left click, buttons always released`, () => {
      const fist = replay('fist', { pointer: 'precise' }, every, off);
      expect(fist.filter((x) => x.t === 'click' || x.t === 'down')).toEqual([]);
      const right = replay('right-click', { pointer: 'precise' }, every, off);
      expect(right.filter((x) => x.t === 'click' && (x as { b: string }).b === 'left')).toEqual([]);
      const pc = replay('pinch-click', { pointer: 'precise' }, every, off).filter((x) => x.t === 'click');
      expect(pc.length).toBe(1); // the recording is ~14 fps, so 1/4 rate is a 3.5 fps camera: the tap still lands once
      for (const name of ['showreel', 'pinch-drag', 'pinch-click']) {
        const a = replay(name, { pointer: 'precise' }, every, off);
        expect(a.filter((x) => x.t === 'down').length).toBe(a.filter((x) => x.t === 'up').length);
      }
    });
  }
});

describe('dwell click', () => {
  it('holding still clicks once, then the cursor must move away before the next', () => {
    const d = new Dwell();
    let clicks = 0;
    for (let t = 0; t <= 2000; t += 33) if (d.update(t, 0.5, 0.5, 900, false, 16 / 9)) clicks++;
    expect(clicks).toBe(1);
    for (let t = 2000; t < 2300; t += 33) d.update(t, 0.5 + (t - 2000) * 0.0003, 0.5, 900, false, 16 / 9);
    for (let t = 2300; t <= 3400; t += 33) if (d.update(t, 0.59, 0.5, 900, false, 16 / 9)) clicks++;
    expect(clicks).toBe(2);
  });
  it('is off by default and never fires while blocked', () => {
    const d = new Dwell();
    for (let t = 0; t <= 3000; t += 33) expect(d.update(t, 0.5, 0.5, 0, false, 1)).toBeNull();
    for (let t = 0; t <= 3000; t += 33) expect(d.update(t, 0.5, 0.5, 900, true, 1)).toBeNull();
  });
  it('through the mapper: a still, armed hand clicks with dwell on, and not with it off', () => {
    const count = (dwellMs: number) => {
      const m = new DesktopMapper(mergeSettings(DEFAULT_SETTINGS, { dwellMs }));
      let n = 0;
      m.map([ev('handfound'), ev('move')], 0, palm(0));
      for (let t = 33; t < 2000; t += 33) n += m.map([ev('move')], t, palm(t)).actions.filter((a) => a.t === 'click').length;
      return n;
    };
    expect(count(900)).toBe(1);
    expect(count(0)).toBe(0);
  });
});

describe('modes', () => {
  it('every mode is a valid settings patch with working flick shortcuts', () => {
    for (const [id, m] of Object.entries(MODES)) {
      const s = mergeSettings(DEFAULT_SETTINGS, applyMode(id)!);
      expect(s.mode).toBe(id);
      for (const v of Object.values(s.flicks)) expect(SHORTCUT_BY_ID[v], `${id} ${v}`).toBeTruthy();
      expect(Object.keys(s).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
      expect(m.blurb.length).toBeGreaterThan(10);
    }
    expect(applyMode('nope')).toBeNull();
  });
  it('switching back to everyday restores the gestures a mode turned off', () => {
    const a = mergeSettings(DEFAULT_SETTINGS, applyMode('access')!);
    expect(a.gestures.swipe).toBe(false);
    const b = mergeSettings(a, applyMode('everyday')!);
    expect(b.gestures).toEqual(DEFAULT_SETTINGS.gestures);
    expect(b.dwellMs).toBe(0);
  });
});

describe('pinch calibration', () => {
  it('counts pinches as rises and falls of the closure', () => {
    const c = new PeakCounter(0.4);
    for (const v of [0.2, 0.3, 0.6, 0.9, 0.7, 0.3, 0.2, 0.5, 0.82, 0.3, 0.45, 0.39, 0.88, 0.2]) c.push(v);
    expect(c.peaks).toEqual([0.9, 0.82, 0.88]);
  });
  it('puts the click just under the weaker real pinches and clear of the relaxed hand', () => {
    const r = calibrate(0.35, [0.9, 0.82, 0.88])!;
    expect(r.pinchAt).toBeGreaterThanOrEqual(75);
    expect(r.pinchAt).toBeLessThanOrEqual(82);
  });
  it('a loose pincher (fingers stop at ~70 %) gets a lower threshold that still clears their relaxed hand', () => {
    const r = calibrate(0.4, [0.7, 0.72, 0.69])!;
    expect(r.pinchAt).toBeLessThan(69);
    expect(r.pinchAt).toBeGreaterThanOrEqual(60);
  });
  it('refuses when pinch and rest look alike', () => {
    expect(calibrate(0.7, [0.78, 0.8, 0.79])).toBeNull();
    expect(calibrate(0.2, [0.9])).toBeNull();
  });
});

describe('precise mode at the edge of the hand zone', () => {
  it('keeps moving while the hand keeps moving, even where the engine zone pins at its edge', () => {
    const m = new DesktopMapper(mergeSettings(DEFAULT_SETTINGS, { restGuard: false, pointer: 'precise' }));
    const at = (t: number, x: number): HandSample => ({ ...palm(t), x });
    let last = { x: 0, y: 0 };
    const grab = (a: InputAction[]) => { for (const x of a) if (x.t === 'move') last = x; };
    grab(m.map([ev('handfound', { x: 1 }), ev('move', { x: 1 })], 0, at(0, 0.5)).actions);
    for (let t = 33; t < 300; t += 33) grab(m.map([ev('move', { x: 1 })], t, at(t, 0.5)).actions);
    const x0 = last.x;
    // The palm keeps travelling toward the user's right (image left); the engine says x = 1 the whole time.
    for (let i = 1; i <= 20; i++) grab(m.map([ev('move', { x: 1 })], 300 + i * 33, at(300 + i * 33, 0.5 - i * 0.004)).actions);
    expect(last.x).toBeGreaterThan(x0 + 0.05);
  });
});

describe('dwell after a pinch click', () => {
  it('a pinch click followed by holding still is one click, not two', () => {
    const m = new DesktopMapper(mergeSettings(DEFAULT_SETTINGS, { dwellMs: 600 }));
    let n = 0;
    m.map([ev('handfound'), ev('move')], 0, palm(0));
    for (let t = 33; t < 300; t += 33) m.map([ev('move')], t, palm(t));
    n += m.map([ev('pinchstart'), ev('pinchend'), ev('pinch'), ev('move')], 300, palm(300)).actions.filter((a) => a.t === 'click').length;
    for (let t = 333; t < 2000; t += 33) n += m.map([ev('move')], t, palm(t)).actions.filter((a) => a.t === 'click').length;
    expect(n).toBe(1);
  });
});

describe('no sluggishness from the click aids', () => {
  it('a hand resting half-curled (closure 0.65, not changing) moves the cursor at full speed', () => {
    const run = (closure: number) => {
      const p = new Pointer();
      for (let i = 0; i < 10; i++) p.update(frame(i * 33, 0.3, 0.5, { closure }), tune('direct'));
      for (let i = 1; i <= 10; i++) p.update(frame(330 + i * 33, 0.3 + i * 0.02, 0.5, { closure }), tune('direct'));
      return p.out.x;
    };
    expect(run(0.65)).toBeCloseTo(run(0.1), 3);
  });
  it('a fast sweep with a noisy closure never freezes', () => {
    const p = new Pointer();
    let froze = false;
    for (let i = 0; i < 20; i++) {
      p.update(frame(i * 33, 0.1 + i * 0.04, 0.5, { closure: 0.3 + (i % 2) * 0.25 }), tune('direct'));
      if (i > 3) froze ||= p.frozen;
    }
    expect(froze).toBe(false);
  });
});

describe('press point', () => {
  it('a tap clicks where the cursor stood when the pinch began, even if the hand drifted during the pinch', () => {
    const m = new DesktopMapper(mergeSettings(DEFAULT_SETTINGS, { restGuard: false, pointer: 'direct' }));
    let last = { x: 0, y: 0 }, clickAt: { x: number; y: number } | null = null;
    const run = (events: EngineEvent[], t: number, closure = 0.1) => {
      for (const a of m.map(events, t, palm(t), false, closure, 0.85).actions) { if (a.t === 'move') last = a; if (a.t === 'click') clickAt = last; }
    };
    run([ev('handfound', { x: 0.4, y: 0.4 })], 0);
    for (let t = 33; t < 330; t += 33) run([ev('move', { x: 0.4, y: 0.4 })], t);
    const before = { ...last };
    run([ev('pinchstart', { x: 0.4, y: 0.4 }), ev('move', { x: 0.4, y: 0.42 })], 363, 0.9);
    for (let t = 396; t < 560; t += 33) run([ev('move', { x: 0.4, y: 0.45 })], t, 0.9);
    run([ev('pinchend'), ev('pinch', { x: 0.4, y: 0.45 }), ev('move', { x: 0.4, y: 0.45 })], 600, 0.2);
    expect(clickAt).not.toBeNull();
    expect(Math.hypot(clickAt!.x - before.x, clickAt!.y - before.y)).toBeLessThan(0.005);
  });
});

describe('pinch closure', () => {
  it('ignores the ring finger and fingers whose gesture is off', () => {
    const g = DEFAULT_SETTINGS.gestures;
    expect(pinchClosure([0.2, 0.3, 0.9, 0.1], g)).toBe(0.3);
    expect(pinchClosure([0.2, 0.8, 0.1, 0.1], { ...g, rightClick: false })).toBe(0.2);
  });
});

describe('1.0.1: the cursor follows the hand like 0.3', () => {
  it('the default (and the v1 core) is the direct cursor', () => {
    expect(DEFAULT_SETTINGS.pointer).toBe('direct');
    expect(coreSettings(mergeSettings(DEFAULT_SETTINGS, { pointer: 'precise' })).pointer).toBe('direct');
  });
  it('on the recorded showreel the cursor stays on the hand: no drift, no long stalls', () => {
    const fx = JSON.parse(fs.readFileSync(new URL('../../../packages/holohand/test/fixtures/showreel.json', import.meta.url), 'utf8'));
    const s = coreSettings(DEFAULT_SETTINGS);
    const engine = new GestureEngine({ ...defaultEngineOptions, ...(engineOptions(s, defaultEngineOptions as never) as object), aspect: fx.aspect });
    const m = new DesktopMapper(s);
    let cur = { x: 0.5, y: 0.5 };
    const off: number[] = [];
    for (const f of fx.frames as { t: number; hands: { landmarks: never }[] }[]) {
      const t = 1000 + f.t;
      const events = engine.update(f.hands, t) as unknown as EngineEvent[];
      const st = engine.state as unknown as { fingers: number[]; threshold: number };
      const p = f.hands.length ? palmSample(f.hands[0].landmarks, t, fx.aspect) : null;
      for (const a of m.map(events, t, p, engine.state.pose === 'fist', pinchClosure(st.fingers, s.gestures), st.threshold).actions) if (a.t === 'move') cur = a;
      const e = events.filter((x) => x.type === 'move' || x.type === 'drag').pop();
      if (e && !m.fist.active) off.push(Math.hypot(DesktopMapper.edge(e.x) - cur.x, DesktopMapper.edge(e.y) - cur.y));
    }
    const mean = off.reduce((a, b) => a + b, 0) / off.length;
    expect(mean).toBeLessThan(0.02); // 1.0.0 (precise): ~0.6, the cursor was nowhere near the hand
  });
});
