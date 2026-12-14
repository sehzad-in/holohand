import { describe, expect, it } from 'vitest';
import { classify, features } from '../src/features';
import { load } from './helpers';

// Frames are real MediaPipe output for the scripted synthetic hand (see e2e/synthetic/timelines.mjs).
const at = (name: string, ms: number) => {
  const fx = load(name);
  const f = fx.frames.reduce((best, fr) => (Math.abs(fr.t - ms) < Math.abs(best.t - ms) ? fr : best));
  return features(f.hands[0].landmarks, fx.aspect);
};

describe('hand features + raw pose classifier', () => {
  it('reads an open palm', () => {
    const f = at('palm-scroll', 500);
    expect(classify(f, 0.35)).toBe('open');
    expect(f.ext.every((e) => e > 1.2)).toBe(true);
  });

  it('reads a fist and does not mistake its thumb for a pinch', () => {
    const f = at('fist', 1600);
    expect(classify(f, 0.35)).toBe('fist');
    expect(f.ext.every((e) => e < 1.05)).toBe(true);
  });

  it('reads a pinch (thumb tip near index tip)', () => {
    const f = at('pinch-click', 2100);
    expect(f.pinchRatio).toBeLessThan(0.35);
    expect(classify(f, 0.35)).toBe('pinch');
  });

  it('a relaxed hand is neither open, pinch nor fist', () => {
    const f = at('pinch-click', 600);
    expect(classify(f, 0.35)).toBe('relaxed');
  });

  it('palm size is positive and the cursor anchor is inside the frame', () => {
    const f = at('pinch-click', 600);
    expect(f.palm).toBeGreaterThan(0.05);
    expect(f.ax).toBeGreaterThan(0);
    expect(f.ax).toBeLessThan(1);
  });
});
