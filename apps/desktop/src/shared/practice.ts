/**
 * Practice targets: eight round targets to click with your hand. The score doubles as a tuning guide: the
 * advice below reads the misses and the time per target and points at the one setting most likely to help.
 */

export interface PracticeStats {
  hits: number;
  misses: number;
  /** Seconds from each target appearing to its hit. */
  times: number[];
}

export interface PracticeAdvice {
  headline: string;
  tip: string;
  /** A settings change worth offering, or null. */
  fix: { label: string; patch: Record<string, number> } | null;
}

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

export function advise(st: PracticeStats, cur: { smoothing: number; sensitivity: number }): PracticeAdvice {
  const t = median(st.times);
  const acc = st.hits / Math.max(1, st.hits + st.misses);
  const headline = `${st.hits} hits${st.misses ? `, ${st.misses} miss${st.misses === 1 ? '' : 'es'}` : ', no misses'} · ${t.toFixed(1)} s per target`;
  if (acc < 0.75 && cur.smoothing < 10) {
    return { headline, tip: 'Clicks are landing next to the targets. More steadiness helps; if pinches fire too early or too late, use "Fit it to my hand".', fix: { label: 'Steadier (+2)', patch: { smoothing: Math.min(10, cur.smoothing + 2) } } };
  }
  if (t > 2.6 && cur.sensitivity < 10) {
    return { headline, tip: 'Accurate, but reaching the targets takes a while. More sensitivity means less hand travel.', fix: { label: 'More sensitive (+2)', patch: { sensitivity: Math.min(10, cur.sensitivity + 2) } } };
  }
  if (acc >= 0.9 && t <= 1.6) return { headline, tip: 'That is mouse territory. Nicely done.', fix: null };
  return { headline, tip: 'Solid. Practice a couple more rounds and it becomes second nature.', fix: null };
}

/** Target positions: spread over the area, never two in a row close together. Deterministic with a seed. */
export function targets(n: number, seed = Date.now()): { x: number; y: number }[] {
  let s = (seed % 2147483646) + 1;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out: { x: number; y: number }[] = [];
  while (out.length < n) {
    const p = { x: 0.1 + r() * 0.8, y: 0.15 + r() * 0.7 };
    const l = out[out.length - 1];
    if (!l || Math.hypot(p.x - l.x, p.y - l.y) > 0.3) out.push(p);
  }
  return out;
}
