import { describe, expect, it } from 'vitest';
import { GestureEngine } from '../src/engine';
import type { HandInput } from '../src/types';
import { load, replay } from './helpers';

describe('gesture engine on recorded MediaPipe fixtures', () => {
  it('pinch-click: exactly one click per pinch, no drag, no false gestures', () => {
    const r = replay(load('pinch-click'), 3);
    expect(r.count('handfound')).toBe(1);
    expect(r.count('pinchstart')).toBe(3);
    expect(r.count('pinch')).toBe(3);
    expect(r.count('pinchend')).toBe(3);
    expect(r.count('dragstart')).toBe(0);
    expect(r.count('swipe')).toBe(0);
    expect(r.count('fist')).toBe(0);
    expect(r.count('handlost')).toBe(0);
  });

  it('pinch-click: the click lands where the cursor was before the fingers closed', () => {
    const r = replay(load('pinch-click'), 1);
    const tap = r.events.find((e) => e.type === 'pinch')!;
    const before = r.events.filter((e) => e.type === 'move' && e.t < tap.t - 900).pop()!;
    expect(Math.hypot(tap.x - before.x, tap.y - before.y)).toBeLessThan(0.02);
  });

  it('pinch-drag: drags to the right and never clicks', () => {
    const r = replay(load('pinch-drag'), 2);
    expect(r.count('dragstart')).toBe(2);
    expect(r.count('dragend')).toBe(2);
    expect(r.count('pinch')).toBe(0);
    const start = r.events.find((e) => e.type === 'dragstart')!;
    const end = r.events.find((e) => e.type === 'dragend')!;
    expect(end.x - start.x).toBeGreaterThan(0.15);
  });

  it('swipe: one swipe right per flick, slow return is not a swipe', () => {
    const r = replay(load('swipe'), 3);
    const swipes = r.events.filter((e) => e.type === 'swipe');
    expect(swipes.length).toBe(3);
    expect(swipes.every((s) => s.type === 'swipe' && s.direction === 'right')).toBe(true);
  });

  it('palm-scroll: open palm scrolls, hand up scrolls content down, cursor stays pinned', () => {
    const r = replay(load('palm-scroll'), 1);
    const scrolls = r.events.filter((e) => e.type === 'scroll') as { dy: number; x: number; y: number; t: number }[];
    expect(scrolls.length).toBeGreaterThan(20);
    const up = scrolls.filter((s) => s.t > 1000 + 900 && s.t < 1000 + 2100).reduce((a, s) => a + s.dy, 0);
    const down = scrolls.filter((s) => s.t > 1000 + 2700 && s.t < 1000 + 3500).reduce((a, s) => a + s.dy, 0);
    expect(up).toBeGreaterThan(0.3);
    expect(down).toBeLessThan(-0.3);
    const xs = scrolls.map((s) => s.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.01);
    expect(r.count('pinch')).toBe(0);
    expect(r.count('swipe')).toBe(0);
  });

  it('fist: fist / fistend pairs, closing the hand never clicks', () => {
    const r = replay(load('fist'), 3);
    expect(r.count('fist')).toBe(3);
    expect(r.count('fistend')).toBe(3);
    expect(r.count('pinch')).toBe(0);
    expect(r.count('dragstart')).toBe(0);
  });

  it('two-hand: both hands pinching scales up, no single-hand click leaks', () => {
    const r = replay(load('two-hand'), 2);
    expect(r.count('twohandstart')).toBe(2);
    expect(r.count('twohandend')).toBe(2);
    const max = Math.max(...r.events.filter((e) => e.type === 'twohand').map((e) => (e.type === 'twohand' ? e.scale : 0)));
    expect(max).toBeGreaterThan(1.5);
    expect(r.count('pinch')).toBe(0);
  });
});

describe('robustness', () => {
  const still = load('pinch-click').frames.filter((f) => f.t < 1200);
  const noisy = (amp: number, seed = 3) => {
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * amp;
    return (h: HandInput[]) => h.map((hand) => ({ ...hand, landmarks: hand.landmarks.map((l) => ({ x: l.x + rnd(), y: l.y + rnd(), z: l.z + rnd() })) }));
  };

  it('a still hand with sensor noise produces no gestures and a steady cursor', () => {
    const e = new GestureEngine({ aspect: 4 / 3 });
    const n = noisy(0.003);
    const xs: number[] = [];
    const types = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const f = still[i % still.length];
      for (const ev of e.update(n(f.hands), 1000 + i * 33)) {
        types.add(ev.type);
        if (ev.type === 'move' && i > 30) xs.push(ev.x * 1280);
      }
    }
    for (const bad of ['pinchstart', 'swipe', 'fist', 'dragstart', 'twohandstart']) expect(types.has(bad)).toBe(false);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(12); // px on a 1280 px wide screen
  });

  it('hysteresis: a pinch hovering at the threshold does not chatter', () => {
    const fx = load('pinch-click');
    const open = fx.frames.find((f) => f.t > 400)!.hands[0].landmarks;
    const closed = fx.frames.find((f) => f.t > 2100)!.hands[0].landmarks;
    const e = new GestureEngine({ aspect: fx.aspect });
    let starts = 0;
    for (let i = 0; i < 200; i++) {
      // Oscillate around the enter threshold after one firm pinch.
      const k = i < 20 ? 0 : i < 30 ? 1 : 0.8 + 0.1 * Math.sin(i);
      const lm = open.map((a, j) => ({ x: a.x + (closed[j].x - a.x) * k, y: a.y + (closed[j].y - a.y) * k, z: a.z + (closed[j].z - a.z) * k }));
      starts += e.update([{ landmarks: lm }], 1000 + i * 33).filter((ev) => ev.type === 'pinchstart').length;
    }
    expect(starts).toBe(1);
  });

  it('debounce: a single-frame pinch glitch is ignored', () => {
    const fx = load('pinch-click');
    const open = fx.frames.find((f) => f.t > 400)!.hands;
    const closed = fx.frames.find((f) => f.t > 2100)!.hands;
    const e = new GestureEngine({ aspect: fx.aspect });
    let starts = 0;
    for (let i = 0; i < 60; i++) starts += e.update(i === 30 ? closed : open, 1000 + i * 33).filter((ev) => ev.type === 'pinchstart').length;
    expect(starts).toBe(0);
  });

  it('brief tracking dropouts do not lose the hand; long ones end the pinch cleanly', () => {
    const fx = load('pinch-click');
    const closed = fx.frames.find((f) => f.t > 2100)!.hands;
    const e = new GestureEngine({ aspect: fx.aspect });
    const types: string[] = [];
    let t = 1000;
    const step = (h: HandInput[]) => { for (const ev of e.update(h, (t += 33))) types.push(ev.type); };
    for (let i = 0; i < 10; i++) step(closed);
    expect(types).toContain('pinchstart');
    for (let i = 0; i < 5; i++) step([]); // ~165 ms gap
    expect(types).not.toContain('handlost');
    for (let i = 0; i < 15; i++) step([]); // ~500 ms gap
    expect(types).toContain('handlost');
    expect(types).toContain('pinchend');
    expect(types).not.toContain('pinch'); // losing the hand is not a click
  });

  it('mirror option flips horizontal motion', () => {
    const fx = load('pinch-drag');
    const a = replay(fx, 1, { mirror: true }), b = replay(fx, 1, { mirror: false });
    const dx = (r: typeof a) => { const s = r.events.find((e) => e.type === 'dragstart')!, en = r.events.find((e) => e.type === 'dragend')!; return en.x - s.x; };
    expect(Math.sign(dx(a))).toBe(1);
    expect(Math.sign(dx(b))).toBe(-1);
  });

  it('features can be disabled', () => {
    expect(replay(load('swipe'), 2, { swipe: false }).count('swipe')).toBe(0);
    expect(replay(load('palm-scroll'), 1, { palmScroll: false }).count('scroll')).toBe(0);
    expect(replay(load('two-hand'), 1, { twoHand: false }).count('twohandstart')).toBe(0);
  });
});
