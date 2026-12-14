/** A single landmark in normalized image coordinates (0..1), z is relative depth. */
export interface Landmark { x: number; y: number; z: number }

/** One detected hand for a single video frame. */
export interface HandInput {
  /** 21 MediaPipe hand landmarks in normalized image space (NOT mirrored). */
  landmarks: Landmark[];
  /** Handedness as reported by the model ("Left" | "Right"). */
  handedness?: string;
  score?: number;
}

export type Pose = 'none' | 'relaxed' | 'open' | 'point' | 'pinch' | 'fist';
export type Finger = 'index' | 'middle' | 'pinky';
export type SwipeDirection = 'left' | 'right' | 'up' | 'down';

/** Output of the pure gesture engine; screen coordinates are normalized 0..1. */
export type GestureEvent =
  | { type: 'handfound' | 'handlost'; x: number; y: number }
  | { type: 'move'; x: number; y: number; pose: Pose; pinch: number }
  | { type: 'pose'; x: number; y: number; pose: Pose; prev: Pose }
  | { type: 'pinchstart' | 'pinchend'; x: number; y: number; finger: Finger }
  | { type: 'pinch' | 'rightclick'; x: number; y: number }
  | { type: 'zoomstart' | 'zoom' | 'zoomend'; x: number; y: number; scale: number; delta: number }
  | { type: 'dragstart' | 'drag' | 'dragend'; x: number; y: number; dx: number; dy: number }
  | { type: 'swipe'; x: number; y: number; direction: SwipeDirection; velocity: number }
  | { type: 'scroll'; x: number; y: number; dx: number; dy: number }
  | { type: 'fist' | 'fistend' | 'openpalm' | 'point'; x: number; y: number }
  | { type: 'twohandstart' | 'twohand' | 'twohandend'; x: number; y: number; scale: number; rotation: number };

export interface EngineOptions {
  /** Mirror the x-axis (selfie view). Default true. */
  mirror: boolean;
  /** How closed (0..1) thumb and finger must be for a pinch to fire, and to let go (hysteresis). 1 = tips touching. */
  pinchAt: number;
  pinchRelease: number;
  /** One knob for everything: 0 = deliberate (firmer pinches, more travel), 1 = hair-trigger. Default 0.5. */
  sensitivity: number;
  /** Which finger does what when it meets the thumb. */
  fingers: { index: boolean; middle: boolean; pinky: boolean };
  /** Frames a pose must persist before it is accepted (debounce). */
  debounceFrames: number;
  /** Normalized cursor distance before a pinch becomes a drag. */
  dragThreshold: number;
  /** Min palm travel for a swipe (in palm lengths), and the max time window (ms). Swipes start from a flat hand. */
  swipeDistance: number;
  swipeWindow: number;
  swipeCooldown: number;
  /** Multiplier for palm-scroll distance. */
  scrollGain: number;
  /** One-Euro cursor filter parameters. */
  smoothing: { minCutoff: number; beta: number };
  /** Adaptive active zone. */
  zone: { adaptive: boolean; scale: number; recenter: number };
  /** Camera aspect ratio (width / height). */
  aspect: number;
  /** Enable features. */
  palmScroll: boolean;
  swipe: boolean;
  twoHand: boolean;
}

export interface EngineState {
  hands: number;
  x: number;
  y: number;
  pose: Pose;
  /** Closure 0..1 of the finger nearest to firing. */
  pinch: number;
  /** Closure 0..1 of thumb with index, middle, ring and pinky. */
  fingers: number[];
  /** The finger that is pinching, if any. */
  finger: Finger | null;
  /** Current effective pinch threshold (after sensitivity). */
  threshold: number;
  pinching: boolean;
  zooming: boolean;
  dragging: boolean;
  scrolling: boolean;
  twoHand: boolean;
}
