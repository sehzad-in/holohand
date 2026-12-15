import { describe, expect, it } from 'vitest';
import { EYES, HeadMapper, MOUTH, headPoint, type FaceInput } from '../src/renderer/head';
import { DEFAULT_SETTINGS, mergeSettings, type InputAction } from '../src/shared/types';
import { applyMode } from '../src/shared/modes';

/** A face whose nose sits `turn` eye-distances right of centre (image space) and `nod` below. */
const face = (turn = 0, nod = 0, jaw = 0): FaceInput => {
  const lm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  lm[33] = { x: 0.45, y: 0.45 }; lm[263] = { x: 0.55, y: 0.45 };
  const d = 0.1 * (4 / 3);
  lm[1] = { x: 0.5 + (turn * d) / (4 / 3), y: 0.45 + 0.6 * d + nod * d };
  return { landmarks: lm, blend: { jawOpen: jaw } };
};
const S = mergeSettings(DEFAULT_SETTINGS, applyMode('head')!);
const run = (h: HeadMapper, frames: [number, FaceInput | null][]) => {
  const acts: InputAction[] = [];
  for (const [t, f] of frames) acts.push(...h.map(f, t, 4 / 3).actions);
  return acts;
};
const lastMove = (a: InputAction[]) => a.filter((x) => x.t === 'move').pop() as { x: number; y: number };

describe('head pointer', () => {
  it('reads head turn, not head position', () => {
    const a = headPoint(face(0.1), 4 / 3)!, b = headPoint({ ...face(0.1), landmarks: face(0.1).landmarks.map((p) => ({ x: p.x + 0.1, y: p.y + 0.05 })) }, 4 / 3)!;
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.x).toBeLessThan(0); // nose to the image right = user turned to their left → cursor left
  });
  it('a quick turn moves the cursor far, the same slow turn back barely moves it', () => {
    const h = new HeadMapper(S);
    const fr: [number, FaceInput][] = [];
    let t = 0;
    for (let i = 0; i < 20; i++) fr.push([(t += 33), face(0)]);
    const a0 = lastMove(run(h, fr));
    const quick: [number, FaceInput][] = [];
    for (let i = 1; i <= 6; i++) quick.push([(t += 33), face(-0.3 * (i / 6))]);
    for (let i = 0; i < 5; i++) quick.push([(t += 33), face(-0.3)]);
    const a1 = lastMove(run(h, quick));
    const slow: [number, FaceInput][] = [];
    for (let i = 1; i <= 90; i++) slow.push([(t += 33), face(-0.3 + 0.3 * (i / 90))]);
    const a2 = lastMove(run(h, slow));
    const out = a1.x - a0.x, back = a1.x - a2.x;
    expect(out).toBeGreaterThan(0.2);
    expect(back).toBeLessThan(out * 0.5);
  });
  it('holding still clicks (dwell), once', () => {
    const h = new HeadMapper(S);
    const fr: [number, FaceInput][] = [];
    for (let t = 0; t < 2500; t += 33) fr.push([t, face(0.02)]);
    expect(run(h, fr).filter((a) => a.t === 'click')).toHaveLength(1);
  });
  it('mouth click: a quick open-close clicks; a yawn and talking-level opening do not', () => {
    const h = new HeadMapper(mergeSettings(S, { mouthClick: true, dwellMs: 0 }));
    let t = 0;
    const fr = (jaws: number[]): [number, FaceInput][] => jaws.map((j) => [(t += 33), face(0, 0, j)]);
    run(h, fr(Array(20).fill(0)));
    expect(run(h, fr([0.2, 0.6, 0.7, 0.7, 0.6, 0.1, 0])).filter((a) => a.t === 'click')).toHaveLength(1);
    expect(run(h, fr([...Array(5).fill(0), 0.3, 0.4, 0.35, 0.2, 0.1, 0])).filter((a) => a.t === 'click')).toHaveLength(0);
    expect(run(h, fr([0.6, ...Array(40).fill(0.8), 0.1, 0])).filter((a) => a.t === 'click')).toHaveLength(0);
    expect(MOUTH.OPEN).toBeGreaterThan(0.4);
  });
  it('no face: nothing moves, nothing clicks', () => {
    const h = new HeadMapper(S);
    const fr: [number, null][] = [];
    for (let t = 0; t < 2000; t += 33) fr.push([t, null]);
    expect(run(h, fr)).toEqual([]);
  });

  it('closing both eyes for 1.5 s pauses (no moves, no dwell clicks); doing it again resumes', () => {
    const h = new HeadMapper(S);
    const shut = (f: FaceInput): FaceInput => ({ ...f, blend: { ...f.blend, eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 } });
    let t = 0;
    const cues: string[] = [];
    const step = (f: FaceInput) => { const o = h.map(f, (t += 33), 4 / 3); cues.push(...o.cues); return o.actions; };
    for (let i = 0; i < 20; i++) step(face(0));
    for (let i = 0; i * 33 < EYES.HOLD_MS + 100; i++) expect(step(shut(face(0)))).toEqual([]);
    expect(h.paused).toBe(true);
    for (let i = 0; i < 5; i++) step(face(0));
    // Paused: turning the head and holding still for 3 s does nothing at all.
    const a: InputAction[] = [];
    for (let i = 0; i < 90; i++) a.push(...step(face(-0.2)));
    expect(a).toEqual([]);
    for (let i = 0; i * 33 < EYES.HOLD_MS + 100; i++) step(shut(face(-0.2)));
    for (let i = 0; i < 5; i++) step(face(-0.2));
    expect(h.paused).toBe(false);
    expect(step(face(-0.2)).some((x) => x.t === 'move')).toBe(true);
    expect(cues.filter((c) => c === 'pause' || c === 'resume')).toEqual(['pause', 'resume']);
  });

  it('a normal blink never pauses or clicks, and holds the cursor while the eyes are shut', () => {
    const h = new HeadMapper(S);
    let t = 0;
    for (let i = 0; i < 20; i++) h.map(face(0), (t += 33), 4 / 3);
    const blink = { ...face(0.05), blend: { jawOpen: 0, eyeBlinkLeft: 0.95, eyeBlinkRight: 0.9 } };
    for (let i = 0; i < 6; i++) expect(h.map(blink, (t += 33), 4 / 3).actions).toEqual([]);
    expect(h.paused).toBe(false);
  });
});
