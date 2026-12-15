import { describe, expect, it } from 'vitest';
import { advise, targets } from '../src/shared/practice';

describe('practice targets', () => {
  it('spreads targets and never puts two in a row close together', () => {
    const t = targets(8, 42);
    expect(t).toHaveLength(8);
    for (let i = 1; i < t.length; i++) expect(Math.hypot(t[i].x - t[i - 1].x, t[i].y - t[i - 1].y)).toBeGreaterThan(0.3);
    for (const p of t) { expect(p.x).toBeGreaterThanOrEqual(0.1); expect(p.x).toBeLessThanOrEqual(0.9); }
    expect(targets(8, 42)).toEqual(t);
  });
  it('many misses → more steadiness', () => {
    const a = advise({ hits: 8, misses: 5, times: [1, 1, 1, 1, 1, 1, 1, 1] }, { smoothing: 5, sensitivity: 6 });
    expect(a.fix?.patch).toEqual({ smoothing: 7 });
    expect(a.headline).toContain('5 misses');
  });
  it('accurate but slow → more sensitivity', () => {
    const a = advise({ hits: 8, misses: 0, times: [3, 3, 3, 3, 3, 3, 3, 3] }, { smoothing: 5, sensitivity: 6 });
    expect(a.fix?.patch).toEqual({ sensitivity: 8 });
  });
  it('fast and accurate → no change', () => {
    expect(advise({ hits: 8, misses: 0, times: [1, 1.2, 1, 1, 1, 1, 1, 1] }, { smoothing: 5, sensitivity: 6 }).fix).toBeNull();
  });
});
