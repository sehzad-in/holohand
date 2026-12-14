/**
 * One-Euro filter (Casiez et al. 2012): low jitter when still, low lag when fast.
 */
const alpha = (dt: number, cutoff: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

export class OneEuro {
  private x: number | undefined;
  private dx = 0;
  private t = 0;
  constructor(public minCutoff = 1, public beta = 0, public dCutoff = 1) {}
  filter(value: number, tMs: number): number {
    if (this.x === undefined) {
      this.x = value;
      this.t = tMs;
      return value;
    }
    const dt = Math.max(1e-3, (tMs - this.t) / 1000);
    this.t = tMs;
    const d = (value - this.x) / dt;
    this.dx += alpha(dt, this.dCutoff) * (d - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += alpha(dt, cutoff) * (value - this.x);
    return this.x;
  }
  reset(): void {
    this.x = undefined;
    this.dx = 0;
  }
}
