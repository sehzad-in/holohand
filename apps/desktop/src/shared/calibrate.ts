/**
 * Pinch calibration: measure how closed the user's relaxed hand reads, then how closed their real pinches read,
 * and put the click threshold between the two, nearer the pinch. Everyone's hand, camera and lighting differ:
 * a threshold that suits one person misses another's clicks or fires on their relaxed hand.
 */

export interface CalibResult {
  /** New "click when fingers are" value, percent. */
  pinchAt: number;
  relaxed: number;
  peaks: number[];
}

/** Peaks of a closure signal: each pinch is a rise above `floor` and a fall back below it. */
export class PeakCounter {
  peaks: number[] = [];
  private cur = 0;
  private inside = false;
  constructor(public floor: number) {}
  push(v: number) {
    if (!this.inside && v > this.floor + 0.04) { this.inside = true; this.cur = v; }
    else if (this.inside) {
      this.cur = Math.max(this.cur, v);
      if (v < this.floor) { this.inside = false; if (this.cur > this.floor + 0.15) this.peaks.push(this.cur); } // small bumps are tremor, not pinches
    }
  }
}

/**
 * `relaxed` = highest closure seen while the hand rested; `peaks` = the highest closure of each pinch.
 * Returns null when the pinches don't stand clear of the relaxed hand.
 */
export function calibrate(relaxed: number, peaks: number[]): CalibResult | null {
  if (peaks.length < 2) return null;
  const sorted = [...peaks].sort((a, b) => a - b);
  // The weakest real pinch should still click: aim just under the second-weakest, never above the median.
  const median = sorted[Math.floor(sorted.length / 2)];
  const target = Math.min(median - 0.06, sorted[Math.min(1, sorted.length - 1)] - 0.04);
  if (median - relaxed < 0.15) return null;
  // Keep clear of the relaxed hand, and inside the slider's range.
  const lo = Math.max(0.6, relaxed + 0.1), hi = 0.95;
  const at = Math.min(hi, Math.max(lo, target));
  return { pinchAt: Math.round(at * 100), relaxed, peaks: sorted };
}
