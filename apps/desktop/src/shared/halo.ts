/**
 * The glowing circle around the cursor. Rule: while hand control is on and the glow setting is on, it is ALWAYS
 * on screen. With a hand in view it is bright and follows the hand; with no hand it stays, dimmer, on the real mouse
 * cursor so you always know where you are and that HoloHand is listening.
 */
export const HALO_IDLE_ALPHA = 0.6;

export interface HaloInput {
  enabled: boolean;
  halo: boolean;
  /** A hand (or face, in hands-free mode) is driving the cursor. */
  tracking: boolean;
  /** Real cursor is on the display the overlay covers. */
  cursorOnScreen: boolean;
}

/** Target opacity of the glow, 0..1. */
export function haloAlpha(i: HaloInput): number {
  if (!i.enabled || !i.halo) return 0;
  if (i.tracking) return 1;
  return i.cursorOnScreen ? HALO_IDLE_ALPHA : 0;
}
