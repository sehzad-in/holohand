/**
 * Keyboard shortcuts a flick can fire. Shared by the panel (pickers), the renderer (mapper) and the main process
 * (validation + the Windows key table), so a combo is either fully mappable or refused: never half-sent.
 */
import type { FlickDir } from './types';

/** Every key name a combo may use. Letters and digits are their own names ('a', '7'). */
export const KEY_NAMES: readonly string[] = [
  'ctrl', 'shift', 'alt', 'win', 'tab', 'esc', 'enter', 'space', 'backspace', 'delete', 'home', 'end', 'insert',
  'left', 'up', 'right', 'down', 'pageup', 'pagedown', 'printscreen',
  'browserback', 'browserforward', 'browserrefresh',
  'medianext', 'mediaprev', 'mediaplay', 'volumeup', 'volumedown', 'volumemute',
  ...'abcdefghijklmnopqrstuvwxyz'.split(''),
  ...'0123456789'.split(''),
  ...Array.from({ length: 12 }, (_, i) => `f${i + 1}`),
];
const KNOWN = new Set(KEY_NAMES);
const ALIAS: Record<string, string> = {
  control: 'ctrl', cmd: 'win', meta: 'win', super: 'win', windows: 'win', escape: 'esc', return: 'enter',
  del: 'delete', ins: 'insert', pgup: 'pageup', pgdn: 'pagedown', prtsc: 'printscreen', option: 'alt',
};

export interface Shortcut { id: string; label: string; combo: string[] }

/** The pick list, grouped roughly by what people reach for. */
export const SHORTCUTS: Shortcut[] = [
  { id: 'none', label: 'Nothing', combo: [] },
  { id: 'arrow-left', label: 'Left arrow (previous slide or photo)', combo: ['left'] },
  { id: 'arrow-right', label: 'Right arrow (next slide or photo)', combo: ['right'] },
  { id: 'arrow-up', label: 'Up arrow', combo: ['up'] },
  { id: 'arrow-down', label: 'Down arrow', combo: ['down'] },
  { id: 'page-up', label: 'Page up', combo: ['pageup'] },
  { id: 'page-down', label: 'Page down', combo: ['pagedown'] },
  { id: 'back', label: 'Back (browser, Explorer)', combo: ['browserback'] },
  { id: 'forward', label: 'Forward', combo: ['browserforward'] },
  { id: 'next-tab', label: 'Next tab (Ctrl+Tab)', combo: ['ctrl', 'tab'] },
  { id: 'prev-tab', label: 'Previous tab (Ctrl+Shift+Tab)', combo: ['ctrl', 'shift', 'tab'] },
  { id: 'new-tab', label: 'New tab (Ctrl+T)', combo: ['ctrl', 't'] },
  { id: 'close-tab', label: 'Close tab (Ctrl+W)', combo: ['ctrl', 'w'] },
  { id: 'reopen-tab', label: 'Reopen closed tab (Ctrl+Shift+T)', combo: ['ctrl', 'shift', 't'] },
  { id: 'switch-app', label: 'Switch app (Alt+Tab)', combo: ['alt', 'tab'] },
  { id: 'task-view', label: 'Task view (Win+Tab)', combo: ['win', 'tab'] },
  { id: 'show-desktop', label: 'Show desktop (Win+D)', combo: ['win', 'd'] },
  { id: 'desktop-left', label: 'Desktop to the left', combo: ['ctrl', 'win', 'left'] },
  { id: 'desktop-right', label: 'Desktop to the right', combo: ['ctrl', 'win', 'right'] },
  { id: 'minimize', label: 'Minimize window (Win+Down)', combo: ['win', 'down'] },
  { id: 'maximize', label: 'Maximize window (Win+Up)', combo: ['win', 'up'] },
  { id: 'snap-left', label: 'Snap window left (Win+Left)', combo: ['win', 'left'] },
  { id: 'snap-right', label: 'Snap window right (Win+Right)', combo: ['win', 'right'] },
  { id: 'close-window', label: 'Close window (Alt+F4)', combo: ['alt', 'f4'] },
  { id: 'screenshot', label: 'Screenshot (Win+Shift+S)', combo: ['win', 'shift', 's'] },
  { id: 'copy', label: 'Copy (Ctrl+C)', combo: ['ctrl', 'c'] },
  { id: 'paste', label: 'Paste (Ctrl+V)', combo: ['ctrl', 'v'] },
  { id: 'undo', label: 'Undo (Ctrl+Z)', combo: ['ctrl', 'z'] },
  { id: 'redo', label: 'Redo (Ctrl+Y)', combo: ['ctrl', 'y'] },
  { id: 'refresh', label: 'Refresh (F5)', combo: ['f5'] },
  { id: 'escape', label: 'Escape', combo: ['esc'] },
  { id: 'play-pause', label: 'Play / pause', combo: ['mediaplay'] },
  { id: 'next-track', label: 'Next track', combo: ['medianext'] },
  { id: 'prev-track', label: 'Previous track', combo: ['mediaprev'] },
  { id: 'volume-up', label: 'Volume up', combo: ['volumeup'] },
  { id: 'volume-down', label: 'Volume down', combo: ['volumedown'] },
  { id: 'mute', label: 'Mute', combo: ['volumemute'] },
  { id: 'custom', label: 'My own shortcut…', combo: [] },
];
export const SHORTCUT_BY_ID: Record<string, Shortcut> = Object.fromEntries(SHORTCUTS.map((s) => [s.id, s]));

export type FlickMap = Record<FlickDir, string>;

/** One-tap presets for the four flick directions. Hand moving right = "go back" like a touchpad swipe. */
export const FLICK_PRESETS: Record<string, { label: string; map: FlickMap }> = {
  arrows: { label: 'Slides and photos (arrow keys)', map: { left: 'arrow-left', right: 'arrow-right', up: 'arrow-up', down: 'arrow-down' } },
  browser: { label: 'Browser (back, forward, tabs)', map: { right: 'back', left: 'forward', up: 'next-tab', down: 'prev-tab' } },
  windows: { label: 'Windows (desktops, task view)', map: { left: 'desktop-right', right: 'desktop-left', up: 'task-view', down: 'show-desktop' } },
  media: { label: 'Music and video', map: { right: 'next-track', left: 'prev-track', up: 'volume-up', down: 'play-pause' } },
};

/** Normalises one key name, or returns null when it can't be sent. */
export function keyName(k: string): string | null {
  const n = k.trim().toLowerCase();
  const a = ALIAS[n] ?? n;
  return KNOWN.has(a) ? a : null;
}

/**
 * Parses "Ctrl + Shift + T" into ['ctrl','shift','t']. Returns null if any key is unknown, or there is no key at all,
 * so a typo never sends a half combo (a lone Win key would open Start).
 */
export function parseCombo(text: string): string[] | null {
  const parts = text.split(/\s*\+\s*|\s+/).filter(Boolean);
  if (!parts.length || parts.length > 4) return null;
  const out: string[] = [];
  for (const p of parts) {
    const k = keyName(p);
    if (!k) return null;
    if (!out.includes(k)) out.push(k);
  }
  return out;
}

/** True if every key in the combo is sendable. */
export function validCombo(combo: string[]): boolean {
  return combo.length > 0 && combo.every((k) => KNOWN.has(k));
}

/** The combo a flick direction fires, or null for nothing. */
export function flickCombo(map: FlickMap, custom: Partial<Record<FlickDir, string>>, dir: FlickDir): string[] | null {
  const id = map[dir];
  if (id === 'custom') return parseCombo(custom[dir] || '');
  const s = SHORTCUT_BY_ID[id];
  return s && s.combo.length ? s.combo : null;
}

/** Pretty form for the UI: ['ctrl','shift','t'] → "Ctrl + Shift + T". */
const PRETTY: Record<string, string> = {
  browserback: 'Browser back', browserforward: 'Browser forward', browserrefresh: 'Browser refresh',
  medianext: 'Next track', mediaprev: 'Previous track', mediaplay: 'Play/pause', volumeup: 'Volume up',
  volumedown: 'Volume down', volumemute: 'Mute', pageup: 'Page Up', pagedown: 'Page Down', printscreen: 'Print Screen',
  left: '←', right: '→', up: '↑', down: '↓', esc: 'Esc',
};
export function comboLabel(combo: string[]): string {
  return combo.map((k) => PRETTY[k] ?? (/^(f\d+|.)$/.test(k) ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1))).join(' + ');
}
