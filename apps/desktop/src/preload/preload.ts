import { contextBridge, ipcRenderer } from 'electron';
import type { InputAction, Settings, Telemetry } from '../shared/types';

const api = {
  getSettings: (): Promise<Settings> => ipcRenderer.invoke('settings:get'),
  setSettings: (patch: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke('settings:set', patch),
  onSettings: (fn: (s: Settings) => void) => { ipcRenderer.on('settings', (_e, s) => fn(s)); },
  info: () => ipcRenderer.invoke('app:info'),
  input: (actions: InputAction[]) => ipcRenderer.send('input', actions),
  release: () => ipcRenderer.send('input:release'),
  alive: () => ipcRenderer.send('alive'),
  onCameraRestart: (fn: () => void) => { ipcRenderer.on('camera:restart', () => fn()); },
  telemetry: (t: Telemetry) => ipcRenderer.send('telemetry', t),
  onTelemetry: (fn: (t: Telemetry) => void) => { ipcRenderer.on('telemetry', (_e, t) => fn(t)); },
  /** Real cursor position on the target display, 0..1. */
  cursor: (): Promise<{ x: number; y: number } | null> => ipcRenderer.invoke('cursor:get'),
  /** Stop sending OS input for `ms` (calibration), 0 = resume. Tracking keeps running. */
  mute: (ms: number) => ipcRenderer.send('input:mute', ms),
  openPanel: () => ipcRenderer.send('panel:open'),
};

contextBridge.exposeInMainWorld('holohand', api);
export type DesktopApi = typeof api;
