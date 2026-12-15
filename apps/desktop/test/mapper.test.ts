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
    expect(off.fingers).toEqual({ index: true, middle: false, pinky: false });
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
