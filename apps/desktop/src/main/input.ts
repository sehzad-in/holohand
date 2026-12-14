import fs from 'node:fs';
import type { InputAction, MouseButton } from '../shared/types';

/** Low-level OS input. Coordinates are physical screen pixels. */
export interface InputBackend {
  name: string;
  moveTo(px: number, py: number): void;
  button(b: MouseButton, down: boolean): void;
  click(b: MouseButton): void;
  /** Wheel deltas in Windows units (120 = one notch). Positive dy scrolls up. */
  wheel(dx: number, dy: number): void;
  zoom(steps: number): void;
  keys(combo: string[]): void;
}

/** Writes every action as a JSON line. Used by tests and on platforms without a native backend yet. */
export function createRecordingBackend(file?: string): InputBackend {
  const log = (o: unknown) => { if (file) fs.appendFileSync(file, JSON.stringify(o) + '\n'); };
  return {
    name: file ? 'recording' : 'none',
    moveTo: (x, y) => log({ t: 'move', x: Math.round(x), y: Math.round(y) }),
    button: (b, down) => log({ t: down ? 'down' : 'up', b }),
    click: (b) => log({ t: 'click', b }),
    wheel: (dx, dy) => log({ t: 'wheel', dx: Math.round(dx), dy: Math.round(dy) }),
    zoom: (steps) => log({ t: 'zoom', steps }),
    keys: (combo) => log({ t: 'keys', combo }),
  };
}

export async function createBackend(): Promise<InputBackend> {
  const rec = process.env.HOLOHAND_INPUT_LOG;
  if (rec) return createRecordingBackend(rec);
  if (process.platform === 'win32') {
    const koffi = (await import('koffi')).default;
    const { createWindowsBackend } = await import('./input-win');
    return createWindowsBackend(koffi);
  }
  // macOS (CGEvent) and Linux (uinput / XTest) backends are next on the roadmap.
  return createRecordingBackend();
}

export interface DisplayRect { x: number; y: number; width: number; height: number }

/**
 * Turns normalized engine actions into OS input. Keeps sub-notch wheel remainders so slow scrolling is smooth,
 * and releases any held button if the hand disappears or control is paused.
 */
export class InputRouter {
  private held = new Set<MouseButton>();
  private acc = { x: 0, y: 0 };
  constructor(public backend: InputBackend, public display: () => DisplayRect, public toPhysical: (x: number, y: number) => { x: number; y: number } = (x, y) => ({ x, y })) {}

  apply(a: InputAction): void {
    switch (a.t) {
      case 'move': {
        const d = this.display();
        const p = this.toPhysical(d.x + clamp01(a.x) * (d.width - 1), d.y + clamp01(a.y) * (d.height - 1));
        this.backend.moveTo(Math.round(p.x), Math.round(p.y));
        break;
      }
      case 'down': if (!this.held.has(a.b)) { this.held.add(a.b); this.backend.button(a.b, true); } break;
      case 'up': if (this.held.has(a.b)) { this.held.delete(a.b); this.backend.button(a.b, false); } break;
      case 'click': this.backend.click(a.b); break;
      case 'scroll': {
        // Accumulate so tiny per-frame deltas still add up; send in 1/4-notch steps (smooth in modern apps).
        this.acc.x += a.dx; this.acc.y += a.dy;
        const q = 30;
        const sx = Math.trunc(this.acc.x / q) * q, sy = Math.trunc(this.acc.y / q) * q;
        if (sx || sy) { this.acc.x -= sx; this.acc.y -= sy; this.backend.wheel(sx, sy); }
        break;
      }
      case 'zoom': this.backend.zoom(a.steps); break;
      case 'keys': this.backend.keys(a.combo); break;
    }
  }

  releaseAll(): void {
    for (const b of this.held) this.backend.button(b, false);
    this.held.clear();
    this.acc = { x: 0, y: 0 };
  }
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
