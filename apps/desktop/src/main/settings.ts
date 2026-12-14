import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SETTINGS, mergeSettings, type Settings } from '../shared/types';

export class SettingsStore {
  data: Settings;
  private timer: NodeJS.Timeout | null = null;
  constructor(private file: string) {
    let saved: Partial<Settings> = {};
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run */ }
    this.data = mergeSettings(DEFAULT_SETTINGS, saved);
  }
  update(patch: Partial<Settings>): Settings {
    this.data = mergeSettings(this.data, patch);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 250);
    return this.data;
  }
  flush(): void {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }
}
