import { describe, it, expect, vi, beforeEach } from 'vitest';
import { attachSounds, voices, EVENT_SOUNDS, type SoundName } from '../src/sounds';

// Minimal Web Audio stand-in: counts the sources each sound schedules.
let started = 0;
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} });
const node = (extra: Record<string, unknown> = {}) => {
  const n: Record<string, unknown> = { connect: (t: unknown) => t, gain: param(), frequency: param(), Q: param(), pan: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), ...extra };
  return n;
};
class FakeCtx {
  sampleRate = 8000; currentTime = 1; state = 'running'; destination = node();
  createGain = () => node(); createStereoPanner = () => node(); createBiquadFilter = () => node(); createDynamicsCompressor = () => node();
  createConvolver = () => node(); createMediaStreamDestination = () => node({ stream: 'STREAM' });
  createOscillator = () => node({ start: () => started++, stop() {} });
  createBufferSource = () => node({ start: () => started++, stop() {} });
  createBuffer = (_c: number, len: number) => ({ sampleRate: this.sampleRate, getChannelData: () => new Float32Array(len) });
  resume() {} close() {}
}

function fakeHand() {
  const fns: ((d: Record<string, unknown>) => void)[] = [];
  return { on: (_t: string, fn: (d: Record<string, unknown>) => void) => { fns.push(fn); return () => fns.splice(0); }, fire: (type: string, d = {}) => fns.forEach((f) => f({ ...d, type })) };
}

beforeEach(() => { started = 0; vi.stubGlobal('AudioContext', FakeCtx); vi.stubGlobal('addEventListener', () => {}); vi.stubGlobal('removeEventListener', () => {}); });

describe('sounds', () => {
  it('maps every gesture sound to a voice', () => {
    for (const name of Object.values(EVENT_SOUNDS)) expect(typeof voices[name as SoundName]).toBe('function');
  });

  it('plays on gesture events and ignores the rest', () => {
    const hh = fakeHand();
    const p = attachSounds(hh);
    hh.fire('move'); hh.fire('frame');
    expect(started).toBe(0);
    hh.fire('pinch');
    expect(started).toBeGreaterThan(0);
    expect(p.stream()).toBe('STREAM');
  });

  it('does not machine-gun the same sound', () => {
    const hh = fakeHand();
    attachSounds(hh);
    hh.fire('pinch');
    const once = started;
    hh.fire('pinch');
    expect(started).toBe(once);
  });

  it('respects muted and only', () => {
    const hh = fakeHand();
    const p = attachSounds(hh, { muted: true, only: ['swipe'] });
    hh.fire('pinch');
    expect(started).toBe(0);
    p.setMuted(false);
    hh.fire('pinch');
    expect(started).toBe(0);
    hh.fire('swipe', { direction: 'left' });
    expect(started).toBeGreaterThan(0);
    expect(p.muted).toBe(false);
  });

  it('detach stops listening', () => {
    const hh = fakeHand();
    attachSounds(hh).detach();
    hh.fire('pinch');
    expect(started).toBe(0);
  });
});

describe('sound gaps', () => {
  it('a flickering fist thuds once', () => {
    const hh = fakeHand();
    attachSounds(hh);
    hh.fire('fist');
    const once = started;
    hh.fire('fist'); hh.fire('fist');
    expect(started).toBe(once);
  });
});
