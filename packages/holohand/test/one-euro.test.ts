import { describe, expect, it } from 'vitest';
import { OneEuro } from '../src/one-euro';

describe('OneEuro filter', () => {
  it('passes a constant signal through unchanged', () => {
    const f = new OneEuro(1, 0);
    for (let i = 0; i < 50; i++) expect(f.filter(0.42, i * 33)).toBeCloseTo(0.42, 10);
  });

  it('removes most jitter from a still hand', () => {
    const f = new OneEuro(1.4, 6);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.02;
    const raw: number[] = [], out: number[] = [];
    for (let i = 0; i < 300; i++) {
      const v = 0.5 + rnd();
      raw.push(v);
      out.push(f.filter(v, i * 33));
    }
    const sd = (a: number[]) => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
    expect(sd(out.slice(30))).toBeLessThan(sd(raw.slice(30)) * 0.5);
  });

  it('keeps lag low on fast motion (speed-adaptive cutoff)', () => {
    const f = new OneEuro(1.4, 6);
    let y = 0;
    for (let i = 0; i <= 15; i++) y = f.filter(i / 15, i * 33); // full sweep in 0.5 s
    expect(1 - y).toBeLessThan(0.12);
  });

  it('reset() forgets history', () => {
    const f = new OneEuro();
    f.filter(1, 0);
    f.reset();
    expect(f.filter(5, 100)).toBe(5);
  });
});
