import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GestureEngine } from '../src/engine';
import type { EngineOptions, GestureEvent, HandInput } from '../src/types';

export interface Fixture { name: string; duration: number; aspect: number; frames: { t: number; hands: HandInput[] }[] }

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const load = (name: string): Fixture => JSON.parse(fs.readFileSync(path.join(DIR, `${name}.json`), 'utf8'));

/** Replays a fixture `loops` times through a fresh engine. Returns every event. */
export function replay(fx: Fixture, loops = 1, opts: Partial<EngineOptions> = {}, map?: (h: HandInput[], t: number) => HandInput[]) {
  const engine = new GestureEngine({ aspect: fx.aspect, ...opts });
  const events: (GestureEvent & { t: number })[] = [];
  const period = fx.duration * 1000;
  for (let l = 0; l < loops; l++) {
    for (const f of fx.frames) {
      const t = 1000 + l * period + f.t;
      const hands = map ? map(f.hands, t) : f.hands;
      for (const e of engine.update(hands, t)) events.push({ ...e, t });
    }
  }
  return { engine, events, count: (type: string) => events.filter((e) => e.type === type).length };
}
