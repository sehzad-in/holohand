import { describe, expect, it } from 'vitest';
import { load, replay } from './helpers';

// Fixtures recorded from real MediaPipe on the synthetic hand, for the gestures added after the first real-hand test.
describe('forgiving gestures', () => {
  it('a pinch with the other fingers curled still clicks (it is not a fist)', () => {
    const r = replay(load('pinch-curled'), 3);
    expect(r.count('pinch')).toBe(3);
    expect(r.count('fist')).toBe(0);
    expect(r.count('rightclick')).toBe(0);
    expect(r.events.filter((e) => e.type === 'pinchstart').every((e) => e.type === 'pinchstart' && e.finger === 'index')).toBe(true);
  });

  it('thumb + middle finger is a right click, never a left click', () => {
    const r = replay(load('right-click'), 3);
    expect(r.count('rightclick')).toBe(3);
    expect(r.count('pinch')).toBe(0);
    expect(r.count('dragstart')).toBe(0);
  });

  it('thumb + pinky zooms: raising the hand zooms in, no click, no drag', () => {
    const r = replay(load('pinky-zoom'), 2);
    expect(r.count('zoomstart')).toBe(2);
    expect(r.count('zoomend')).toBe(2);
    expect(r.count('pinch')).toBe(0);
    expect(r.count('dragstart')).toBe(0);
    const ends = r.events.filter((e) => e.type === 'zoomend');
    for (const e of ends) expect(e.type === 'zoomend' && e.scale).toBeGreaterThan(1.5);
  });

  it('a lazy flick with a relaxed hand still swipes, once per flick', () => {
    const r = replay(load('swipe-lazy'), 3);
    const swipes = r.events.filter((e) => e.type === 'swipe');
    expect(swipes.length).toBe(3);
    expect(swipes.every((s) => s.type === 'swipe' && s.direction === 'right')).toBe(true);
  });

  it('a flick the tracker loses halfway still swipes', () => {
    const fx = load('swipe');
    // Drop every frame after the hand starts moving fast, as motion blur does on real webcams.
    const r = replay(fx, 1, {}, (h, t) => (t - 1000 > 1080 && t - 1000 < 1700 ? [] : h));
    expect(r.count('swipe')).toBe(1);
  });

  it('sensitivity: hair-trigger mode lowers the pinch threshold and still clicks once', () => {
    const fx = load('pinch-curled');
    const strict = replay(fx, 1, { sensitivity: 0 }, (h) => h.map((x) => ({ ...x })));
    const loose = replay(fx, 1, { sensitivity: 1 });
    expect(loose.count('pinch')).toBe(1);
    expect(strict.engine.state.threshold).toBeGreaterThan(loose.engine.state.threshold);
  });
});

describe('flicks the tracker cannot follow', () => {
  it('the hand vanishes on one side and reappears on the other: still one swipe', () => {
    const fx = load('swipe');
    // Lose the hand for most of the motion and long enough to count as lost (> 260 ms).
    const r = replay(fx, 1, {}, (h, t) => (t - 1000 > 1000 && t - 1000 < 1400 ? [] : h));
    expect(r.count('handlost')).toBe(1);
    expect(r.count('swipe')).toBe(1);
  });
});
