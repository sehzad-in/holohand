// Script-tag entry: exposes window.HoloHand and supports <script data-autostart data-options='{...}'>.
import HoloHand from './index';

const w = window as unknown as { HoloHand: typeof HoloHand };
w.HoloHand = HoloHand;
const cs = document.currentScript as HTMLScriptElement | null;
if (cs && cs.hasAttribute('data-autostart')) {
  let opts = {};
  try { opts = JSON.parse(cs.getAttribute('data-options') || '{}'); } catch { /* ignore */ }
  const go = () => HoloHand.start(opts);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
  else go();
}
export default HoloHand;
