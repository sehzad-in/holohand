/** Tiny synthesized UI sounds (no audio files). */
export class Sounds {
  private ctx: AudioContext | null = null;
  enabled = true;
  volume = 0.5;

  private ac() {
    if (!this.ctx) this.ctx = new AudioContext({ latencyHint: 'interactive' });
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  private blip(f0: number, f1: number, dur: number, gain: number, type: OscillatorType = 'sine', delay = 0) {
    const ctx = this.ac(), t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain * this.volume, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private whoosh(up: boolean) {
    const ctx = this.ac(), t = ctx.currentTime, dur = 0.22;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf;
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(up ? 500 : 2200, t);
    bp.frequency.exponentialRampToValueAtTime(up ? 2200 : 500, t + dur);
    g.gain.value = 0.35 * this.volume;
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(t);
  }

  play(cue: string) {
    if (!this.enabled || this.volume <= 0) return;
    try {
      switch (cue) {
        case 'click': this.blip(1500, 900, 0.045, 0.32); break;
        case 'right-click': this.blip(900, 600, 0.05, 0.3); this.blip(900, 600, 0.05, 0.22, 'sine', 0.06); break;
        case 'drag': this.blip(420, 300, 0.07, 0.3, 'triangle'); break;
        case 'grab': this.blip(300, 240, 0.06, 0.22, 'triangle'); break;
        case 'zoom': this.blip(700, 1100, 0.06, 0.2, 'triangle'); break;
        case 'found': this.blip(660, 990, 0.09, 0.12); break;
        case 'toggle-on': this.blip(520, 1040, 0.12, 0.25); break;
        case 'toggle-off': this.blip(1040, 520, 0.12, 0.25); break;
        default: if (cue.startsWith('swipe-')) this.whoosh(cue === 'swipe-up' || cue === 'swipe-right');
      }
    } catch { /* audio unavailable */ }
  }
}
