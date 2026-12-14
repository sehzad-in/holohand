// Script-tag entry for the sounds add-on. Load after holohand.js:
//   <script src="holohand.js"></script>
//   <script src="holohand-sounds.js"></script>
//   button.onclick = () => { HoloHand.start(); HoloHand.sounds(); }
// or add data-autostart to this tag to attach on the first click or key press.
import { attachSounds, voices, EVENT_SOUNDS, GAPS, renderOffline, type SoundOptions } from './sounds';

const w = window as unknown as { HoloHand?: Record<string, unknown>; HoloHandSounds: unknown };
const api = { attachSounds, voices, EVENT_SOUNDS, GAPS, renderOffline };
w.HoloHandSounds = api;
if (w.HoloHand) w.HoloHand.sounds = (o?: SoundOptions) => attachSounds(w.HoloHand as never, o);
const cs = document.currentScript as HTMLScriptElement | null;
if (cs && cs.hasAttribute('data-autostart')) {
  let opts: SoundOptions = {};
  try { opts = JSON.parse(cs.getAttribute('data-options') || '{}'); } catch { /* ignore */ }
  // Browsers only allow audio after a user gesture, so wait for the first one.
  const go = () => { removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); attachSounds(w.HoloHand as never, opts); };
  addEventListener('pointerdown', go, true);
  addEventListener('keydown', go, true);
}
export default api;
