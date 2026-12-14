import { describe, expect, it } from 'vitest';
import { DesktopMapper } from '../src/renderer/mapper';
import { FistScroll, PalmAim, Steady, palmSample, type HandSample } from '../src/renderer/hand-gestures';
import { filterHands } from '../src/renderer/hands';
import { comboToVk, VK } from '../src/main/input-win';
import { FLICK_PRESETS, KEY_NAMES, SHORTCUTS, SHORTCUT_BY_ID, flickCombo, parseCombo } from '../src/shared/shortcuts';
import { DEFAULT_SETTINGS as S, mergeSettings, type InputAction } from '../src/shared/types';

const hand = (t: number, x: number, y: number, straight = 4, nx = 0, ny = 0): HandSample => ({ t, x, y, size: 0.15, aspect: 4 / 3, straight, nx, ny });
const tune = { base: 600, natural: true };

describe('shortcuts', () => {
  it('every key name has a Windows virtual-key code', () => {
    for (const k of KEY_NAMES) expect(VK[k], k).toBeGreaterThan(0);
  });
  it('every built-in shortcut and preset is fully mappable (no lone Win key)', () => {
    for (const s of SHORTCUTS) if (s.combo.length) expect(comboToVk(s.combo), s.id).toHaveLength(s.combo.length);
    for (const p of Object.values(FLICK_PRESETS)) for (const id of Object.values(p.map)) expect(SHORTCUT_BY_ID[id], id).toBeTruthy();
    expect(comboToVk(['win', 'd'])).toEqual([0x5b, 0x44]);
  });
  it('refuses a combo with any unknown key', () => {
    expect(comboToVk(['win', 'nope'])).toBeNull();
    expect(parseCombo('Ctrl + Shift + T')).toEqual(['ctrl', 'shift', 't']);
    expect(parseCombo('win+d')).toEqual(['win', 'd']);
    expect(parseCombo('Ctrl+Banana')).toBeNull();
    expect(parseCombo('')).toBeNull();
  });
  it('custom flick directions use the typed combo', () => {
    const s = mergeSettings(S, { flicks: { ...S.flicks, up: 'custom' }, flickCustom: { up: 'alt+f4' } });
    expect(flickCombo(s.flicks, s.flickCustom, 'up')).toEqual(['alt', 'f4']);
    expect(flickCombo(s.flicks, s.flickCustom, 'left')).toEqual(['left']);
  });
  it('old swipeAction settings migrate to per-direction shortcuts', () => {
    const s = mergeSettings(S, { swipeAction: 'desktops' });
    expect(s.flicks.down).toBe('show-desktop');
    expect('swipeAction' in s).toBe(false);
  });
});

describe('hand choice', () => {
  const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const L = { landmarks: lm, handedness: 'Left', score: 0.9 }, R = { landmarks: lm, handedness: 'Right', score: 0.9 };
  it('right-only ignores a lone left hand', () => {
    // MediaPipe calls a real right hand "Left" on an unmirrored webcam frame.
    expect(filterHands([R], 'right')).toEqual([]);
    expect(filterHands([L], 'right')).toEqual([L]);
    expect(filterHands([R, L], 'right')).toEqual([L]);
    expect(filterHands([L], 'left')).toEqual([]);
    expect(filterHands([L, R], 'auto')).toHaveLength(2);
  });
});

describe('fist scroll in every direction', () => {
  const run = (dx: number, dy: number) => {
    const f = new FistScroll();
    let x = 0.5, y = 0.5, sx = 0, sy = 0;
    for (let i = 0; i < 12; i++) {
      const w = f.update(hand(i * 33, x, y, 0), true, tune);
      sx += w.dx; sy += w.dy;
      x += dx; y += dy;
    }
    return { sx, sy };
  };
  it('sideways: the page follows the fist', () => {
    // Image x is unmirrored: the user's hand moving to their right is image x going down.
    const r = run(-0.012, 0.001);
    expect(r.sx).toBeLessThan(-100); // content moves right → wheel left
    expect(r.sy).toBe(0); // locked to sideways: a wobble doesn't scroll up/down
  });
  it('up/down locks out sideways wobble', () => {
    const r = run(0.002, 0.012);
    expect(r.sy).toBeGreaterThan(100);
    expect(r.sx).toBe(0);
  });
  it('diagonal pans both ways', () => {
    const r = run(-0.01, 0.01);
    expect(r.sx).toBeLessThan(-50);
    expect(r.sy).toBeGreaterThan(50);
  });
  it('flings sideways too', () => {
    const m = new DesktopMapper(S);
    let t = 0, x = 0.5;
    m.map([], t, hand(t, x, 0.5, 0), false);
    for (let i = 0; i < 10; i++) { t += 33; x -= 0.015; m.map([], t, hand(t, x, 0.5, 0), true); }
    t += 33;
    m.map([], t, hand(t, x, 0.5, 4), false);
    const g = m.tick(t + 16) as { t: string; dx: number }[];
    expect(g[0].dx).toBeLessThan(0);
  });
});

describe('steadiness', () => {
  it('ignores tremor inside the circle, passes real moves', () => {
    const st = new Steady();
    st.apply(0.5, 0.5, 0.005, 1);
    for (let i = 0; i < 50; i++) {
      const p = st.apply(0.5 + (Math.random() - 0.5) * 0.006, 0.5 + (Math.random() - 0.5) * 0.006, 0.005, 1);
      expect(p).toEqual({ x: 0.5, y: 0.5 });
    }
    const p = st.apply(0.6, 0.5, 0.005, 1);
    expect(p.x).toBeCloseTo(0.595, 5);
  });
  it('a resting, shaky hand sends no cursor moves', () => {
    const m = new DesktopMapper(S);
    const moves: InputAction[] = [];
    m.map([{ type: 'handfound', x: 0.5, y: 0.5 }], 0, hand(0, 0.5, 0.5));
    for (let i = 1; i < 40; i++) {
      const j = (Math.random() - 0.5) * 0.004;
      moves.push(...m.map([{ type: 'move', x: 0.5 + j, y: 0.5 - j }], i * 33, hand(i * 33, 0.5, 0.5)).actions.filter((a) => a.t === 'move'));
    }
    expect(moves).toHaveLength(0);
  });
});

describe('palm aim', () => {
  it('tilting the palm moves the cursor; it freezes while pinching', () => {
    const a = new PalmAim();
    a.update(hand(0, 0.5, 0.5, 4, 0, 0), false, 0.8);
    let o = { x: 0, y: 0 };
    // Palm turned toward the user's right = normal swings to image left (−x) → cursor right.
    for (let t = 16; t < 600; t += 16) o = a.update(hand(t, 0.5, 0.5, 4, -0.4, 0), false, 0.8);
    expect(o.x).toBeGreaterThan(0.25);
    const held = o.x;
    for (let t = 600; t < 900; t += 16) o = a.update(hand(t, 0.5, 0.5, 4, 0.2, 0), true, 0.8);
    expect(o.x).toBe(held);
    // Letting go continues from where it was, no jump.
    o = a.update(hand(900, 0.5, 0.5, 4, 0.2, 0), false, 0.8);
    expect(Math.abs(o.x - held)).toBeLessThan(0.02);
  });
  it('palm normal points at the camera and follows a yaw turn', () => {
    // Flat palm facing the camera: wrist low, knuckles above, all at the same depth.
    const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    lm[0] = { x: 0.5, y: 0.7, z: 0 }; lm[5] = { x: 0.45, y: 0.5, z: 0 }; lm[17] = { x: 0.58, y: 0.52, z: 0 }; lm[9] = { x: 0.5, y: 0.5, z: 0 };
    const flat = palmSample(lm, 0, 4 / 3);
    expect(Math.abs(flat.nx!)).toBeLessThan(0.05);
    // Pinky side pushed away from the camera (+z): the palm now faces image-right.
    lm[17] = { ...lm[17], z: 0.05 };
    const turned = palmSample(lm, 0, 4 / 3);
    expect(turned.nx!).toBeGreaterThan(0.2); // like a card whose right edge is pushed back: it faces right
  });
});
