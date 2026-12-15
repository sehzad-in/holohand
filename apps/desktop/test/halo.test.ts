import { describe, expect, it } from 'vitest';
import { HALO_IDLE_ALPHA, haloAlpha } from '../src/shared/halo';
import { DEFAULT_SETTINGS } from '../src/shared/types';
import { MODES, applyMode } from '../src/shared/modes';

const on = { enabled: true, halo: true, tracking: false, cursorOnScreen: true };

describe('cursor glow', () => {
  it('is fully bright while a hand drives the cursor', () => {
    expect(haloAlpha({ ...on, tracking: true })).toBe(1);
  });
  it('stays on screen (dimmer) with no hand in view: it never just disappears', () => {
    expect(haloAlpha(on)).toBe(HALO_IDLE_ALPHA);
    expect(HALO_IDLE_ALPHA).toBeGreaterThanOrEqual(0.5);
  });
  it('only hides when hand control is paused, the glow is switched off, or the mouse is on another screen', () => {
    expect(haloAlpha({ ...on, enabled: false, tracking: true })).toBe(0);
    expect(haloAlpha({ ...on, halo: false, tracking: true })).toBe(0);
    expect(haloAlpha({ ...on, cursorOnScreen: false })).toBe(0);
    expect(haloAlpha({ ...on, cursorOnScreen: false, tracking: true })).toBe(1);
  });
  it('is on by default and no mode turns it off', () => {
    expect(DEFAULT_SETTINGS.halo).toBe(true);
    for (const id of Object.keys(MODES)) expect(applyMode(id)!.halo ?? true).toBe(true);
  });
});
