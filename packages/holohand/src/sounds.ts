// HoloHand sounds: optional gesture sound effects, synthesized in the browser with Web Audio.
// No audio files, no network, nothing to license. Ships as a separate add-on so the core stays small:
//   import { attachSounds } from 'holohand/sounds'          (npm)
//   <script src=".../holohand-sounds.js"></script>          (script tag: attaches to window.HoloHand)
// Every sound can be swapped for your own file with `files: { click: '/sfx/click.ogg' }`.

export type SoundName = 'found' | 'lost' | 'press' | 'click' | 'context' | 'grab' | 'release' | 'swipe' | 'stretch' | 'unstretch' | 'fist';

export interface SoundOptions {
  /** Master volume 0..1. Default 0.6. */
  volume?: number;
  /** Start muted. Default false. */
  muted?: boolean;
  /** Replace any synthesized sound with an audio file URL (decoded once, played instead). */
  files?: Partial<Record<SoundName, string>>;
  /** Which sounds to play. Default: all. */
  only?: SoundName[];
}

export interface SoundPlayer {
  play(name: SoundName, detail?: Record<string, unknown>): void;
  setVolume(v: number): void;
  setMuted(m: boolean): void;
  readonly muted: boolean;
  /** A MediaStream of everything HoloHand plays, for recording clips with sound. */
  stream(): MediaStream;
  detach(): void;
}

export interface Bus { ctx: BaseAudioContext; dry: AudioNode; wet: AudioNode }

const env = (g: GainNode, t: number, peak: number, attack: number, decay: number) => {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
};

function tone(b: Bus, t: number, type: OscillatorType, f0: number, f1: number, glide: number, peak: number, attack: number, decay: number, wet = 0.5, pan = 0) {
  const { ctx } = b;
  const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + glide);
  env(g, t, peak, attack, decay);
  p.pan.value = pan;
  o.connect(g).connect(p);
  p.connect(b.dry);
  if (wet) { const s = ctx.createGain(); s.gain.value = wet; p.connect(s).connect(b.wet); }
  o.start(t);
  o.stop(t + attack + decay + 0.05);
}

let noiseBuf: AudioBuffer | null = null;
function noise(b: Bus, t: number, dur: number, filter: BiquadFilterType, f0: number, f1: number, q: number, peak: number, attack: number, wet = 0.4, pan0 = 0, pan1 = pan0) {
  const { ctx } = b;
  if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = s / 0x3fffffff - 1; }
  }
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
  src.buffer = noiseBuf;
  src.loop = true;
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, peak, attack, dur - attack);
  p.pan.setValueAtTime(pan0, t);
  p.pan.linearRampToValueAtTime(pan1, t + dur);
  src.connect(f).connect(g).connect(p);
  p.connect(b.dry);
  if (wet) { const s = ctx.createGain(); s.gain.value = wet; p.connect(s).connect(b.wet); }
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

/** The sound design. Each voice schedules itself at time `t` on any (Offline)AudioContext. */
export const voices: Record<SoundName, (b: Bus, t: number, d: Record<string, unknown>) => void> = {
  // Hand appears: a soft two-note power-up.
  found: (b, t) => {
    tone(b, t, 'sine', 523, 784, 0.18, 0.09, 0.02, 0.5, 0.6);
    tone(b, t + 0.09, 'sine', 1046, 1568, 0.2, 0.05, 0.02, 0.6, 0.8);
  },
  lost: (b, t) => tone(b, t, 'sine', 784, 392, 0.25, 0.08, 0.01, 0.3, 0.5),
  // Fingers touch: a tiny glass tick.
  press: (b, t) => {
    tone(b, t, 'sine', 2900, 2600, 0.04, 0.07, 0.002, 0.06, 0.2);
    noise(b, t, 0.03, 'highpass', 6000, 5000, 0.7, 0.05, 0.002, 0.1);
  },
  // A completed pinch (click): a crystalline bell.
  click: (b, t) => {
    const f = 1320;
    tone(b, t, 'sine', f, f, 0, 0.16, 0.003, 0.42, 0.7);
    tone(b, t, 'sine', f * 2.76, f * 2.76, 0, 0.05, 0.002, 0.22, 0.8);
    tone(b, t, 'sine', f * 5.4, f * 5.4, 0, 0.025, 0.001, 0.1, 0.9);
    tone(b, t, 'triangle', f / 2, f / 2, 0, 0.04, 0.004, 0.12, 0.2);
  },
  // Right click (thumb + middle): the same bell a fifth lower, with a soft second strike.
  context: (b, t) => {
    const f = 880;
    tone(b, t, 'sine', f, f, 0, 0.13, 0.003, 0.36, 0.7, 0.15);
    tone(b, t, 'sine', f * 2.76, f * 2.76, 0, 0.04, 0.002, 0.18, 0.8, 0.15);
    tone(b, t + 0.07, 'sine', f * 1.5, f * 1.5, 0, 0.06, 0.003, 0.3, 0.8, 0.15);
  },
  // Pinch-drag begins: a soft magnetic lock.
  grab: (b, t) => {
    tone(b, t, 'sine', 220, 330, 0.09, 0.13, 0.006, 0.2, 0.3);
    tone(b, t + 0.01, 'sine', 990, 1320, 0.08, 0.04, 0.004, 0.14, 0.6);
  },
  // Let go of a drag: an airy release.
  release: (b, t) => {
    noise(b, t, 0.28, 'bandpass', 2600, 700, 1.4, 0.15, 0.01, 0.5);
    tone(b, t, 'sine', 660, 440, 0.15, 0.04, 0.005, 0.2, 0.6);
  },
  // Swipe: a whoosh that travels across the stereo field in the swipe's direction.
  swipe: (b, t, d) => {
    const dir = d.direction === 'left' ? -1 : d.direction === 'right' ? 1 : 0;
    noise(b, t, 0.42, 'bandpass', 380, 3200, 1.1, 0.34, 0.12, 0.45, -0.85 * dir, 0.85 * dir);
    noise(b, t + 0.06, 0.36, 'bandpass', 3200, 900, 2.5, 0.06, 0.08, 0.6, -0.5 * dir, 0.7 * dir);
    tone(b, t + 0.05, 'sine', 520, 1040, 0.25, 0.03, 0.06, 0.3, 0.7, 0.5 * dir);
  },
  // Both hands pinch: a rising shimmer chord.
  stretch: (b, t) => {
    [659, 831, 988, 1319].forEach((f, i) => {
      tone(b, t + i * 0.035, 'sine', f * 0.995, f, 0.3, 0.05, 0.04, 1.3, 0.9, (i - 1.5) * 0.4);
      tone(b, t + i * 0.035, 'sine', f * 1.006, f * 1.003, 0.3, 0.02, 0.05, 1.1, 1, -(i - 1.5) * 0.4);
    });
  },
  unstretch: (b, t) => {
    [1319, 988, 659].forEach((f, i) => tone(b, t + i * 0.03, 'sine', f, f * 0.98, 0.3, 0.035, 0.01, 0.45, 0.8));
  },
  // Fist: a low, soft thud.
  fist: (b, t) => {
    tone(b, t, 'sine', 140, 48, 0.16, 0.3, 0.004, 0.32, 0.15);
    noise(b, t, 0.09, 'lowpass', 900, 200, 0.8, 0.12, 0.003, 0.1);
  },
};

/** Gesture event -> sound. */
export const EVENT_SOUNDS: Record<string, SoundName> = {
  handfound: 'found', handlost: 'lost', pinchstart: 'press', pinch: 'click', rightclick: 'context', dragstart: 'grab', dragend: 'release',
  swipe: 'swipe', twohandstart: 'stretch', twohandend: 'unstretch', zoomstart: 'stretch', zoomend: 'unstretch', fist: 'fist',
};

/** Minimum seconds between two plays of the same sound (a flickering fist should thud once, not three times). */
export const GAPS: Partial<Record<SoundName, number>> = { fist: 0.6, found: 0.5, lost: 0.5, swipe: 0.15 };
const gap = (n: SoundName) => GAPS[n] ?? 0.05;

/** Master chain: voices -> (dry + small generated room) -> soft limiter -> gain. */
export function makeBus(ctx: BaseAudioContext, out: AudioNode): Bus & { master: GainNode } {
  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const verb = ctx.createConvolver();
  const len = Math.floor(ctx.sampleRate * 1.8);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  let s = 777;
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = (s / 0x3fffffff - 1) * Math.pow(1 - i / len, 3.2); }
  }
  verb.buffer = ir;
  // Voices are written quiet; one makeup gain brings them to UI-sound level, the compressor catches stacks.
  dry.gain.value = 2.8;
  wet.gain.value = 0.32 * 2.8;
  dry.connect(comp);
  wet.connect(verb).connect(comp);
  comp.connect(master).connect(out);
  return { ctx, dry, wet, master };
}

interface HoloHandLike { on(type: string, fn: (d: Record<string, unknown>) => void): () => void }

/** Attach gesture sounds to HoloHand. Call it from a user gesture (a click) so the browser allows audio. */
export function attachSounds(hh?: HoloHandLike, o: SoundOptions = {}): SoundPlayer {
  const target = hh || (window as unknown as { HoloHand: HoloHandLike }).HoloHand;
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  const rec = ctx.createMediaStreamDestination();
  const bus = makeBus(ctx, ctx.destination);
  bus.master.connect(rec);
  let volume = o.volume ?? 0.6, muted = !!o.muted;
  const apply = () => bus.master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.02);
  apply();
  // Started without a click (e.g. camera already allowed)? Browsers keep audio locked until the first gesture.
  const unlock = () => { if (ctx.state === 'suspended') ctx.resume(); removeEventListener('pointerdown', unlock, true); removeEventListener('keydown', unlock, true); };
  if (ctx.state === 'suspended') { addEventListener('pointerdown', unlock, true); addEventListener('keydown', unlock, true); }
  const files: Partial<Record<SoundName, AudioBuffer>> = {};
  for (const [name, url] of Object.entries(o.files || {}) as [SoundName, string][]) {
    fetch(url).then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).then((buf) => (files[name] = buf)).catch(() => {});
  }
  const last: Partial<Record<SoundName, number>> = {};
  const play = (name: SoundName, d: Record<string, unknown> = {}) => {
    if (muted || (o.only && !o.only.includes(name))) return;
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime + 0.005;
    if ((last[name] ?? -1e9) > t - gap(name)) return; // never machine-gun the same sound
    last[name] = t;
    const buf = files[name];
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(bus.dry);
      src.start(t);
    } else voices[name](bus, t, d);
  };
  const off = target.on('*', (d) => {
    const name = EVENT_SOUNDS[d.type as string];
    if (name) play(name, d);
  });
  return {
    play,
    setVolume(v) { volume = Math.max(0, Math.min(1, v)); apply(); },
    setMuted(m) { muted = m; apply(); },
    get muted() { return muted; },
    stream: () => rec.stream,
    detach() { off(); unlock(); ctx.close(); },
  };
}

/** Render a list of timed gesture sounds offline (used to score the README film). */
export async function renderOffline(events: { t: number; name: SoundName; detail?: Record<string, unknown> }[], seconds: number, sampleRate = 48000): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const bus = makeBus(ctx, ctx.destination);
  bus.master.gain.value = 0.8;
  for (const e of events) voices[e.name](bus, Math.max(0, e.t), e.detail || {});
  return ctx.startRendering();
}
