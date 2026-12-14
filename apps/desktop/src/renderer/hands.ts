import type { HandInput } from 'holohand/types';
import type { Settings } from '../shared/types';

/** Hand choice: with "right only", a lone left hand is ignored (and vice versa). */
export function filterHands(hands: HandInput[], pref: Settings['hand']): HandInput[] {
  if (pref === 'auto' || hands.length === 0) return hands;
  // MediaPipe labels handedness as if the image were mirrored (selfie camera); raw webcam frames are not, so a real
  // right hand comes back labelled "Left".
  const want = pref === 'right' ? 'Left' : 'Right';
  return hands.filter((h) => h.handedness === want);
}
