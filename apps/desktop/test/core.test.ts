import { describe, expect, it } from 'vitest';
import { CORE_EDITABLE, coreSettings } from '../src/shared/core';
import { DEFAULT_SETTINGS, mergeSettings } from '../src/shared/types';

describe('v1 core lock', () => {
  const saved = mergeSettings(DEFAULT_SETTINGS, {
    control: 'head', mouthClick: true, dwellMs: 900, palmAim: true, pointer: 'direct', halo: false,
    gestures: { ...DEFAULT_SETTINGS.gestures, zoom: true, swipe: true }, sensitivity: 8, restGuard: false, pinchAt: 80,
  });

  it('switches every hidden feature off in what the app runs on', () => {
    const s = coreSettings(saved);
    expect(s).toMatchObject({ control: 'hand', mouthClick: false, dwellMs: 0, palmAim: false, pointer: 'precise', halo: true });
    expect(s.gestures).toEqual({ leftClick: true, drag: true, rightClick: true, scroll: true, zoom: false, swipe: false });
  });

  it("keeps the user's own tuning and never touches the saved object", () => {
    const s = coreSettings(saved);
    expect(s).toMatchObject({ sensitivity: 8, restGuard: false, pinchAt: 80 });
    expect(saved.palmAim).toBe(true);
    expect(saved.gestures.zoom).toBe(true);
  });

  it('lifts the lock only when asked (dev and tests)', () => {
    expect(coreSettings(saved, true)).toBe(saved);
  });

  it('lets the panel change only the four v1 settings plus on/off and first-run', () => {
    expect([...CORE_EDITABLE].sort()).toEqual(['cameraId', 'enabled', 'launchAtLogin', 'onboarded', 'sensitivity', 'sounds']);
  });
});
