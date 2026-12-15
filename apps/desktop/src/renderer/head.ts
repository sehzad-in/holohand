/**
 * Hands-free head pointer, for people who can't use their hands (or have them busy): turn your head to move the
 * cursor, hold still to click (dwell), or open your mouth briefly to click.
 *
 * Built like a head mouse such as Project Gameface: the cursor follows how fast the head turns, with strong
 * acceleration, so a quick turn crosses the screen and a slow turn back barely moves it. That slow return is how you
 * re-centre your head without a clutch.
 *
 * The pointing signal is the nose tip relative to the eyes, in eye-distances: it changes when the head turns, not when
 * it shifts, so leaning in or sitting back doesn't move the cursor.
 */
import { Dwell, OneEuro, Pointer, type PointerTuning } from './pointer';
import type { InputAction, Settings } from '../shared/types';

export interface FaceInput {
  /** 478 face landmarks, image space (0..1), unmirrored. */
  landmarks: { x: number; y: number; z?: number }[];
  /** Blendshape scores by name (jawOpen, browInnerUp, ...). */
  blend: Record<string, number>;
}

const NOSE = 1, EYE_R = 33, EYE_L = 263;
/** Eye-distances of nose travel per screen width / height. A ~15° turn ≈ 0.25 eye-distances. */
const SPAN_X = 0.55, SPAN_Y = 0.4;
/** Mouth click: open past OPEN, close below SHUT, within this many ms. A longer opening (a yawn) does nothing. */
export const MOUTH = { OPEN: 0.5, SHUT: 0.25, MIN_MS: 120, MAX_MS: 800 };
/**
 * Hands-free pause: close both eyes for HOLD_MS to pause, again to resume. Someone who can't reach the keyboard needs
 * a way to stop the cursor (to read, talk or rest) without a dwell click landing wherever they stop. Any closed-eye
 * moment (a blink) also holds the cursor still, because the head dips slightly as the eyes close.
 */
export const EYES = { CLOSED: 0.55, OPEN: 0.3, HOLD_MS: 1500 };

export function headPoint(f: FaceInput, aspect: number): { x: number; y: number; d: number } | null {
  const l = f.landmarks;
  if (!l || l.length < 264) return null;
  const a = l[EYE_R], b = l[EYE_L], n = l[NOSE];
  const d = Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  if (d < 1e-3) return null;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  // Mirror x: turning your head to your right moves the nose to the image's left → the cursor goes right.
  return { x: (-(n.x - mx) * aspect) / d, y: (n.y - my) / d, d };
}

export class HeadMapper {
  readonly pointer = new Pointer();
  readonly dwell = new Dwell();
  private fx = new OneEuro(1.2, 6);
  private fy = new OneEuro(1.2, 6);
  private mouth: { t: number; at: { x: number; y: number } } | null = null;
  private present = false;
  private foundAt = 0;
  private closedAt: number | null = null;
  private toggled = false;
  /** Paused by closing the eyes: the face is still tracked but nothing moves or clicks. */
  paused = false;
  screenAspect = 16 / 9;

  constructor(public s: Settings) {}

  private get tuning(): PointerTuning {
    return {
      mode: 'precise',
      gain: Math.pow(1.12, this.s.sensitivity - 6),
      steadyR: 0.0015 + this.s.smoothing * 0.0009,
      aspect: this.screenAspect,
      accel: { slow: 0.25, fast: 2.2 },
    };
  }

  /** One camera frame: the face (or null) → OS input. */
  map(face: FaceInput | null, now: number, aspect: number): { actions: InputAction[]; cues: string[] } {
    const actions: InputAction[] = [], cues: string[] = [];
    const p = face ? headPoint(face, aspect) : null;
    if (!p) {
      if (this.present) { this.present = false; this.mouth = null; this.dwell.reset(); this.pointer.reacquire('precise'); cues.push('lost'); }
      return { actions, cues };
    }
    if (!this.present) { this.present = true; this.foundAt = now; this.fx.reset(); this.fy.reset(); cues.push('found'); }
    // --- Eyes: a long close toggles pause; any close holds the cursor.
    const eyes = Math.min(face!.blend.eyeBlinkLeft ?? 0, face!.blend.eyeBlinkRight ?? 0);
    if (eyes > EYES.CLOSED) {
      this.closedAt ??= now;
      if (!this.toggled && now - this.closedAt >= EYES.HOLD_MS) {
        this.toggled = true;
        this.paused = !this.paused;
        this.mouth = null;
        this.dwell.reset();
        cues.push(this.paused ? 'pause' : 'resume');
      }
    } else if (eyes < EYES.OPEN) {
      if (this.toggled && !this.paused) this.pointer.reacquire('precise');
      this.closedAt = null;
      this.toggled = false;
    }
    if (this.paused || this.closedAt !== null) {
      this.fx.reset(); this.fy.reset();
      this.pointer.reacquire('precise');
      return { actions, cues };
    }
    const sm = 1.2 * Math.pow(0.8, this.s.smoothing - 5);
    this.fx.minCutoff = this.fy.minCutoff = sm;
    const x = this.fx.filter(p.x / SPAN_X, now), y = this.fy.filter(p.y / SPAN_Y, now);
    const jaw = this.s.mouthClick ? face!.blend.jawOpen ?? 0 : 0;
    // The jaw is the "pinch" here: opening it fast freezes the cursor, so the click lands where you were looking.
    const out = this.pointer.update({ t: now, x, y, closure: jaw, thr: MOUTH.OPEN, hold: now - this.foundAt < 150, dragging: false }, this.tuning);
    actions.push({ t: 'move', x: out.x, y: out.y });

    const armed = now - this.foundAt > 400;
    if (this.s.mouthClick && armed) {
      if (!this.mouth && jaw > MOUTH.OPEN) this.mouth = { t: now, at: this.pointer.pressPoint(now) };
      else if (this.mouth && jaw < MOUTH.SHUT) {
        const dt = now - this.mouth.t, at = this.mouth.at;
        this.mouth = null;
        if (dt >= MOUTH.MIN_MS && dt <= MOUTH.MAX_MS) { this.click(actions, at); cues.push('click'); }
      } else if (this.mouth && now - this.mouth.t > MOUTH.MAX_MS * 2) this.mouth = null;
    }
    if (this.s.dwellMs > 0 && armed && this.s.gestures.leftClick) {
      const at = this.dwell.update(now, out.x, out.y, this.s.dwellMs, !!this.mouth || jaw > MOUTH.SHUT, this.screenAspect);
      if (at) { this.click(actions, at); cues.push('click'); }
    }
    return { actions, cues };
  }

  private click(actions: InputAction[], at: { x: number; y: number }) {
    actions.push({ t: 'move', x: at.x, y: at.y }, { t: 'click', b: 'left' });
    this.pointer.jump(at.x, at.y);
    this.dwell.clicked(at.x, at.y);
  }

  syncCursor(x: number, y: number) { this.pointer.jump(x, y); }
  reset() { this.present = false; this.mouth = null; this.closedAt = null; this.toggled = false; this.paused = false; this.dwell.reset(); this.pointer.reset(); }
}
