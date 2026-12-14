import { describe, expect, it } from 'vitest';
import { DesktopMapper } from '../src/renderer/mapper';
import { Snapper } from '../src/main/input';
import { DEFAULT_SETTINGS as S, mergeSettings, type InputAction } from '../src/shared/types';

const hand = (t: number, x: number, y: number, straight = 4) => ({ t, x, y, size: 0.15, aspect: 4 / 3, straight });
const ev = (type: string, extra: Record<string, unknown> = {}) => ({ type, x: 0.5, y: 0.5, ...extra });

describe('fist scroll', () => {
  it('page follows the fist, cursor stays parked, flings on release', () => {
    const m = new DesktopMapper(S);
    const all: InputAction[] = [];
    let t = 0, y = 0.5;
    m.map([ev('move')], t, hand(t, 0.5, y, 0), false);
    for (let i = 0; i < 12; i++) { t += 33; y += 0.012; all.push(...m.map([ev('move', { y: 0.5 + i * 0.02 })], t, hand(t, 0.5, y, 0), true).actions); }
    const wheel = all.filter((a) => a.t === 'scroll') as { dy: number }[];
    expect(wheel.length).toBeGreaterThan(5);
    expect(wheel.every((a) => a.dy > 0)).toBe(true); // fist down → content down → wheel up (natural)
    expect(all.some((a) => a.t === 'move')).toBe(false); // cursor parked
    t += 33;
    m.map([ev('move', { y: 0.75 })], t, hand(t, 0.5, y + 0.012), false);
    expect(m.tick(t + 16).length).toBe(1); // glide
  });

  it('respects natural scrolling off', () => {
    const m = new DesktopMapper(mergeSettings(S, { naturalScroll: false }));
    let u = 0;
    for (let i = 0; i < 4; i++) for (const a of m.map([], i * 33, hand(i * 33, 0.5, 0.5 + i * 0.02, 0), true).actions) if (a.t === 'scroll') u += a.dy;
    expect(u).toBeLessThan(0);
  });

  it('faster fist moves scroll further for the same distance', () => {
    const run = (dt: number) => {
      const m = new DesktopMapper(S);
      let sum = 0;
      for (let i = 0; i < 10; i++) for (const a of m.map([], i * dt, hand(i * dt, 0.5, 0.4 + i * 0.01, 0), true).actions) if (a.t === 'scroll') sum += a.dy;
      return sum;
    };
    expect(run(15)).toBeGreaterThan(run(120) * 1.5);
  });

  it('an open or relaxed hand never scrolls or clicks', () => {
    const m = new DesktopMapper(S);
    const a: InputAction[] = [];
    for (let i = 0; i < 20; i++) a.push(...m.map([ev('move')], i * 33, hand(i * 33, 0.5, 0.3 + i * 0.01), false).actions);
    expect(a.filter((x) => x.t !== 'move')).toEqual([]);
  });
});

describe('flick', () => {
  it('a flat-hand flick fires once; slow moves and fist moves never do', () => {
    const m = new DesktopMapper(S);
    const keys: string[][] = [];
    // Image x decreasing = the user's hand moving to their right (selfie mirror).
    for (let i = 0; i < 8; i++) for (const a of m.map([], i * 33, hand(i * 33, 0.6 - i * 0.04, 0.5), false).actions) if (a.t === 'keys') keys.push(a.combo);
    expect(keys).toEqual([['right']]);
    const slow = new DesktopMapper(S);
    let n = 0;
    for (let i = 0; i < 40; i++) for (const a of slow.map([], i * 33, hand(i * 33, 0.7 - i * 0.008, 0.5), false).actions) if (a.t === 'keys') n++;
    expect(n).toBe(0);
    const fist = new DesktopMapper(S);
    let f = 0;
    for (let i = 0; i < 8; i++) for (const a of fist.map([], i * 33, hand(i * 33, 0.6 - i * 0.04, 0.5, 0), false).actions) if (a.t === 'keys') f++;
    expect(f).toBe(0);
  });

  it('ignores the return stroke, maps to the chosen action, and can be off', () => {
    const m = new DesktopMapper(mergeSettings(S, { swipeAction: 'history' }));
    const keys: string[][] = [];
    let t = 0;
    for (let i = 0; i < 8; i++, t += 33) for (const a of m.map([], t, hand(t, 0.3 + i * 0.04, 0.5), false).actions) if (a.t === 'keys') keys.push(a.combo);
    t += 200;
    for (let i = 0; i < 8; i++, t += 33) for (const a of m.map([], t, hand(t, 0.58 - i * 0.04, 0.5), false).actions) if (a.t === 'keys') keys.push(a.combo);
    expect(keys).toEqual([['browserforward']]);
    const off = new DesktopMapper(mergeSettings(S, { swipeAction: 'off' }));
    let n = 0;
    for (let i = 0; i < 8; i++) for (const a of off.map([], i * 33, hand(i * 33, 0.3 + i * 0.04, 0.5), false).actions) if (a.t === 'keys') n++;
    expect(n).toBe(0);
  });
});

describe('sticky window buttons', () => {
  const btns = [{ x: 1700, y: 0, w: 46, h: 32 }, { x: 1746, y: 0, w: 46, h: 32 }, { x: 1792, y: 0, w: 46, h: 32 }];
  it('locks onto the nearest button and lets go only after moving clearly away', () => {
    const s = new Snapper((_x, y) => (y < 120 ? btns : []));
    expect(s.apply(1820, 40)).toEqual({ x: 1815, y: 16 });
    expect(s.apply(1760, 20)).toEqual({ x: 1769, y: 16 });
    expect(s.apply(1760, 300)).toEqual({ x: 1760, y: 300 });
    s.enabled = false;
    expect(s.apply(1820, 20)).toEqual({ x: 1820, y: 20 });
  });
});

describe('fist guard', () => {
  it('a pinch that starts right after a fist (fingers opening past the thumb) never clicks', () => {
    const m = new DesktopMapper(S);
    m.map([], 0, null, true);
    m.map([], 33, null, true);
    const a = m.map([ev('pinchstart', { finger: 'middle' }), ev('rightclick', { finger: 'middle' })], 200).actions;
    expect(a.filter((x) => x.t !== 'move')).toEqual([]);
    const later = m.map([ev('pinchstart', { finger: 'middle' }), ev('rightclick', { finger: 'middle' })], 1200).actions;
    expect(later).toContainEqual({ t: 'click', b: 'right' });
  });
});

describe('closing into a fist', () => {
  it('a pinch that turns into a fist is not a click', () => {
    const m = new DesktopMapper(S);
    m.map([ev('pinchstart'), ev('dragstart')], 0, null, false);
    const a = m.map([ev('pinchend'), ev('dragend')], 66, null, true).actions;
    expect(a.filter((x) => x.t !== 'move')).toEqual([]);
  });
});
