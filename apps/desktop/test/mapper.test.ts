import { describe, expect, it } from 'vitest';
import { DesktopMapper, engineOptions } from '../src/renderer/mapper';
import { DEFAULT_SETTINGS, mergeSettings } from '../src/shared/types';
import { InputRouter, type InputBackend } from '../src/main/input';

const S = DEFAULT_SETTINGS;
const ev = (type: string, extra: Record<string, unknown> = {}) => ({ type, x: 0.5, y: 0.5, ...extra });

describe('DesktopMapper', () => {
  it('index tap = left click at the pinch point', () => {
    const m = new DesktopMapper(S);
    const out = m.map([ev('pinchstart', { finger: 'index' }), ev('pinchend', { finger: 'index' }), ev('pinch', { finger: 'index', x: 0.3, y: 0.4 })], 0);
    expect(out.actions).toContainEqual({ t: 'click', b: 'left' });
    const mv = out.actions.find((a) => a.t === 'move');
    expect(mv).toBeTruthy();
    expect(out.cues).toContain('click');
  });

  it('at 5 fps, a pinch that touched a fist never clicks, however long it is held after', () => {
    const m = new DesktopMapper(S);
    // Fingers sweep past the thumb while closing into a fist, the fist shows for one frame, then the hand opens slowly.
    const a: { t: string }[] = [];
    a.push(...m.map([ev('pinchstart', { finger: 'index' }), ev('dragstart', { finger: 'index' })], 1000).actions);
    a.push(...m.map([], 1200, null, true).actions);
    for (let t = 1400; t < 2400; t += 200) a.push(...m.map([ev('move')], t).actions);
    a.push(...m.map([ev('pinchend', { finger: 'index' }), ev('dragend', { finger: 'index' }), ev('pinch', { finger: 'index' })], 2400).actions);
    expect(a.filter((x) => x.t === 'click' || x.t === 'down')).toEqual([]);
  });

  // Replays of real traces (sandbox e2e, ~10 fps) where the engine reported a closing fist's pinch late.
  const palm = (t: number, straight: number) => ({ t, x: 0.5, y: 0.5, size: 0.2, aspect: 4 / 3, straight, nz: 1 });
  const noRest = mergeSettings(S, { restGuard: false });

  it('a pinch reported after the fingers were shut for 600 ms (a fist closing) never clicks', () => {
    const m = new DesktopMapper(noRest);
    const a: { t: string }[] = [];
    const frames: [number, number, number][] = [[0, 3, 0.42], [100, 2, 0.48], [200, 1, 0.53], [300, 0, 1], [400, 0, 1], [500, 0, 1], [600, 0, 1], [700, 0, 1], [800, 0, 1]];
    for (const [t, st, cl] of frames) a.push(...m.map([ev('move')], t, palm(t, st), false, cl, 0.85).actions);
    a.push(...m.map([ev('pinchstart', { finger: 'index' }), ev('move')], 900, palm(900, 0), false, 1, 0.85).actions);
    a.push(...m.map([ev('move')], 1000, palm(1000, 0), false, 1, 0.85).actions);
    a.push(...m.map([ev('pinchend', { finger: 'index' }), ev('pinch', { finger: 'index' })], 1100, palm(1100, 2), false, 0.35, 0.85).actions);
    expect(a.filter((x) => x.t === 'click' || x.t === 'down')).toEqual([]);
  });

  it('an open hand curling shut, its pinch reported 2 frames late, never starts a drag', () => {
    const m = new DesktopMapper(noRest);
    const a: { t: string }[] = [];
    const frames: [number, number, number][] = [[0, 3, 0.36], [100, 3, 0.56], [200, 2, 0.39], [300, 0, 0.64], [400, 0, 0.83], [500, 0, 1], [600, 0, 1]];
    for (const [t, st, cl] of frames) a.push(...m.map([ev('move')], t, palm(t, st), false, cl, 0.85).actions);
    a.push(...m.map([ev('pinchstart', { finger: 'index' }), ev('move')], 740, palm(740, 0), false, 1, 0.85).actions);
    a.push(...m.map([ev('dragstart', { finger: 'index' }), ev('drag', { finger: 'index' })], 820, palm(820, 0), false, 1, 0.85).actions);
    for (let t = 920; t < 1600; t += 100) a.push(...m.map([ev('drag', { finger: 'index', x: 0.5, y: 0.5 + (t - 900) / 2000 })], t, palm(t, 0), false, 1, 0.85).actions);
    expect(a.filter((x) => x.t === 'click' || x.t === 'down')).toEqual([]);
  });

  it('a deliberate pinch still clicks: open hand, fingers meet on the frame the pinch is reported', () => {
    const m = new DesktopMapper(noRest);
    const a: { t: string }[] = [];
    for (const [t, cl] of [[0, 0.15], [100, 0.15], [200, 0.46]]) a.push(...m.map([ev('move')], t, palm(t, 3), false, cl, 0.85).actions);
    a.push(...m.map([ev('pinchstart', { finger: 'index' }), ev('move')], 300, palm(300, 0), false, 1, 0.85).actions);
    a.push(...m.map([ev('move')], 400, palm(400, 1), false, 0.95, 0.85).actions);
    a.push(...m.map([ev('pinchend', { finger: 'index' }), ev('pinch', { finger: 'index' })], 500, palm(500, 1), false, 0.3, 0.85).actions);
    expect(a.filter((x) => x.t === 'click')).toHaveLength(1);
  });

  it('at 30 fps, an open palm curling straight into a pinch (2-frame debounce) still clicks', () => {
    const m = new DesktopMapper(noRest);
    const a: { t: string }[] = [];
    for (let t = 0; t <= 300; t += 33) a.push(...m.map([ev('move')], t, palm(t, 4), false, 0.15, 0.85).actions);
    a.push(...m.map([ev('move')], 333, palm(333, 0), false, 0.9, 0.85).actions);
    a.push(...m.map([ev('move')], 366, palm(366, 0), false, 1, 0.85).actions);
    a.push(...m.map([ev('pinchstart', { finger: 'index' }), ev('move')], 400, palm(400, 0), false, 1, 0.85).actions);
    a.push(...m.map([ev('pinchend', { finger: 'index' }), ev('pinch', { finger: 'index' })], 520, palm(520, 0), false, 0.3, 0.85).actions);
    // Curled and open a moment ago: the click waits ~120 ms to rule out a fist, then lands.
    expect(a.filter((x) => x.t === 'click')).toHaveLength(0);
    for (let t = 553; t <= 700; t += 33) a.push(...m.map([ev('move')], t, palm(t, 0), false, 0.3, 0.85).actions);
    expect(a.filter((x) => x.t === 'click')).toHaveLength(1);
  });

  it('an open hand snapping shut, its index tapping the thumb on the way into a fist, never clicks', () => {
    const m = new DesktopMapper(noRest);
    const a: { t: string }[] = [];
    for (let t = 0; t <= 300; t += 100) a.push(...m.map([ev('move')], t, palm(t, 4), false, 0.2, 0.85).actions);
    // The pinch is reported the frame the fingers meet, and released the next as the index tucks under the thumb.
    a.push(...m.map([ev('pinchstart', { finger: 'index' }), ev('move')], 400, palm(400, 1), false, 0.95, 0.85).actions);
    a.push(...m.map([ev('pinchend', { finger: 'index' }), ev('pinch', { finger: 'index' })], 500, palm(500, 0), false, 0.6, 0.85).actions);
    // Then the fist is recognised.
    for (let t = 600; t <= 900; t += 100) a.push(...m.map([ev('move')], t, palm(t, 0), true, 0.6, 0.85).actions);
    expect(a.filter((x) => x.t === 'click' || x.t === 'down')).toEqual([]);
  });

  it('a hand closing into a fist never starts a drag, even when the fingertips jump before the fist shows', () => {
    const m = new DesktopMapper(S);
    const a: { t: string }[] = [];
    // ~9 fps: the index tip passes the thumb and leaps across the frame while the other fingers curl.
    a.push(...m.map([ev('pinchstart', { finger: 'index' }), ev('dragstart', { finger: 'index' })], 1000).actions);
    a.push(...m.map([ev('drag', { finger: 'index', x: 0.5, y: 0.62 })], 1110).actions);
    a.push(...m.map([ev('drag', { finger: 'index', x: 0.5, y: 0.66 })], 1220, null, true).actions);
    for (let t = 1330; t < 2400; t += 110) a.push(...m.map([ev('drag', { finger: 'index', x: 0.5, y: 0.7 })], t, null, true).actions);
    a.push(...m.map([ev('pinchend', { finger: 'index' }), ev('dragend', { finger: 'index' })], 2400).actions);
    expect(a.filter((x) => x.t === 'click' || x.t === 'down')).toEqual([]);
  });

  it('a real pinch-and-move still drags', () => {
    const m = new DesktopMapper(S);
    const a: { t: string }[] = [];
    a.push(...m.map([ev('pinchstart', { finger: 'index' }), ev('dragstart', { finger: 'index' })], 1000).actions);
    for (let t = 1033, y = 0.5; t < 1800; t += 33, y += 0.01) a.push(...m.map([ev('drag', { finger: 'index', x: 0.5, y })], t).actions);
    expect(a.filter((x) => x.t === 'down')).toHaveLength(1);
  });

  it('at 5 fps, a clean tap well after a fist still clicks', () => {
    const m = new DesktopMapper(S);
    m.map([], 1000, null, true);
    for (let t = 1200; t < 3000; t += 200) m.map([], t);
    m.map([ev('pinchstart', { finger: 'index' })], 3000);
    const a = m.map([ev('pinchend', { finger: 'index' }), ev('pinch', { finger: 'index' })], 3200).actions;
    expect(a).toContainEqual({ t: 'click', b: 'left' });
  });

  it('works with the current engine (no finger field) as index', () => {
    const m = new DesktopMapper(S);
    expect(m.map([ev('pinch')], 0).actions).toContainEqual({ t: 'click', b: 'left' });
  });

  it('middle tap = right click, never a left click', () => {
    const m = new DesktopMapper(S);
    const a = m.map([ev('pinchstart', { finger: 'middle' }), ev('rightclick', { finger: 'middle' }), ev('pinchend', { finger: 'middle' })], 0).actions;
    expect(a).toContainEqual({ t: 'click', b: 'right' });
    expect(a).not.toContainEqual({ t: 'click', b: 'left' });
  });

  it('index drag = button down, moves, button up', () => {
    const m = new DesktopMapper(S);
    const a = [
      ...m.map([ev('pinchstart'), ev('dragstart', { finger: 'index' })], 0).actions,
      ...m.map([ev('drag', { finger: 'index', x: 0.7 }), ev('move', { x: 0.7 })], 33).actions,
      ...m.map([ev('pinchend', { finger: 'index' }), ev('dragend', { finger: 'index' })], 66).actions,
    ];
    const kinds = a.filter((x) => x.t !== 'move').map((x) => x.t);
    expect(kinds).toEqual(['down', 'up']);
    expect(m.isDragging).toBe(false);
  });

  it('a shaky pinch the engine calls a drag is still a click', () => {
    const m = new DesktopMapper(S);
    const a = [
      ...m.map([ev('pinchstart'), ev('dragstart', { x: 0.5 })], 0).actions,
      ...m.map([ev('drag', { x: 0.52 }), ev('move', { x: 0.52 })], 100).actions,
      ...m.map([ev('pinchend'), ev('dragend')], 200).actions,
    ];
    expect(a.filter((x) => x.t !== 'move')).toEqual([{ t: 'click', b: 'left' }]);
  });

  it('losing the hand mid-drag releases the button', () => {
    const m = new DesktopMapper(S);
    m.map([ev('dragstart')], 0);
    m.map([ev('drag', { x: 0.9 })], 10);
    expect(m.map([ev('handlost')], 20).actions).toContainEqual({ t: 'up', b: 'left' });
  });

  it('pinky zoom accumulates log-scale into ctrl+wheel notches', () => {
    const m = new DesktopMapper(S);
    const steps: number[] = [];
    m.map([ev('zoomstart', { finger: 'pinky' })], 0);
    for (let i = 0; i < 10; i++) for (const a of m.map([ev('zoom', { delta: 0.05 })], i * 33).actions) if (a.t === 'zoom') steps.push(a.steps);
    expect(steps.reduce((s, v) => s + v, 0)).toBe(4); // 0.5 / 0.12
    for (const a of m.map([ev('zoom', { delta: -0.3 })], 400).actions) if (a.t === 'zoom') expect(a.steps).toBeLessThan(0);
  });

  it('disabled gestures emit nothing', () => {
    const m = new DesktopMapper(mergeSettings(S, { gestures: { leftClick: false, rightClick: false, zoom: false, scroll: false } as never }));
    const a = m.map([ev('pinch'), ev('rightclick'), ev('zoom', { delta: 1 })], 0).actions;
    expect(a.filter((x) => x.t !== 'move')).toEqual([]);
  });

  it('edge margin makes the screen corners reachable', () => {
    expect(DesktopMapper.edge(0.03)).toBe(0);
    expect(DesktopMapper.edge(0.97)).toBe(1);
    expect(DesktopMapper.edge(0.5)).toBeCloseTo(0.5);
  });
});

describe('engineOptions', () => {
  it('uses the finger-aware options when the engine has them', () => {
    const o = engineOptions(mergeSettings(S, { sensitivity: 10, pinchAt: 90 }), { sensitivity: 0.5, pinchAt: 0.85 });
    expect(o.sensitivity).toBe(1);
    // The engine shifts pinchAt by (sensitivity - 0.5) * 0.3; the desktop pre-compensates so the slider value is exact.
    expect((o.pinchAt as number) - ((o.sensitivity as number) - 0.5) * 0.3).toBeCloseTo(0.9);
    const off = engineOptions(mergeSettings(S, { gestures: { ...S.gestures, rightClick: false, zoom: false } }), { pinchAt: 0.85 });
    // Pinky stays tracked with zoom off, so a pinky pinch is never mistaken for an index click.
    expect(off.fingers).toEqual({ index: true, middle: false, pinky: true });
  });
  it('falls back to zone size + pinch thresholds on the current engine', () => {
    const lo = engineOptions(mergeSettings(S, { sensitivity: 1 }), {}) as { zone: { scale: number }; pinchEnter: number; pinchExit: number };
    const hi = engineOptions(mergeSettings(S, { sensitivity: 10 }), {}) as { zone: { scale: number } };
    expect(hi.zone.scale).toBeLessThan(lo.zone.scale);
    expect(lo.pinchExit).toBeGreaterThan(lo.pinchEnter);
  });
});

describe('InputRouter', () => {
  const rec = () => {
    const calls: unknown[][] = [];
    const b: InputBackend = { name: 't', moveTo: (...a) => calls.push(['move', ...a]), button: (...a) => calls.push(['btn', ...a]), click: (...a) => calls.push(['click', ...a]), wheel: (...a) => calls.push(['wheel', ...a]), zoom: (...a) => calls.push(['zoom', ...a]), keys: (...a) => calls.push(['keys', ...a]) };
    return { b, calls };
  };
  it('maps normalized moves onto the target display', () => {
    const { b, calls } = rec();
    const r = new InputRouter(b, () => ({ x: 1920, y: 0, width: 1920, height: 1080 }));
    r.apply({ t: 'move', x: 0, y: 0 });
    r.apply({ t: 'move', x: 1, y: 1 });
    expect(calls).toEqual([['move', 1920, 0], ['move', 3839, 1079]]);
  });
  it('accumulates small wheel deltas and releases held buttons', () => {
    const { b, calls } = rec();
    const r = new InputRouter(b, () => ({ x: 0, y: 0, width: 100, height: 100 }));
    for (let i = 0; i < 5; i++) r.apply({ t: 'scroll', dx: 0, dy: 10 });
    expect(calls).toEqual([['wheel', 0, 30]]);
    r.apply({ t: 'down', b: 'left' });
    r.apply({ t: 'down', b: 'left' });
    r.releaseAll();
    expect(calls.filter((c) => c[0] === 'btn')).toEqual([['btn', 'left', true], ['btn', 'left', false]]);
  });
});
