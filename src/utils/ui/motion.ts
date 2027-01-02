import type { SpringConfig } from "@/utils/ui/spring";

/**
 * Shared SwiftUI-style motion tokens so archive cards, chrome and search surfaces
 * all settle with the same physical character (gentle overshoot, never floaty).
 */
export const MOTION_SPRING = {
  /** Layout: tracks chrome transitions with a restrained spring settle (~0.5% overshoot). */
  calm: { response: 0.26, dampingFraction: 0.82 } satisfies SpringConfig,
  /** Pointer-driven 3D tilt and lift: slightly livelier than layout. */
  spatial: { response: 0.36, dampingFraction: 0.84 } satisfies SpringConfig,
  /** Pointer tilt axes: continuous velocity-preserving retarget. */
  tilt: { response: 0.3, dampingFraction: 0.76 } satisfies SpringConfig,
  /** Tactile press down / release. */
  press: { response: 0.22, dampingFraction: 0.68 } satisfies SpringConfig,
  /** Opacity-only fades: no overshoot. */
  fade: { response: 0.16, dampingFraction: 1 } satisfies SpringConfig,
  /** Toast banner presence: gentle overshoot, velocity-preserving reversal. */
  toast: { response: 0.32, dampingFraction: 0.86 } satisfies SpringConfig,
  /** Toast opacity fade: critically damped so alpha never clips to zero early. */
  toastFade: { response: 0.24, dampingFraction: 1 } satisfies SpringConfig,
  /** Toast stack reflow when siblings enter, leave, or resize. */
  toastStack: { response: 0.28, dampingFraction: 0.88 } satisfies SpringConfig,
  /** Horizontal drag release snap-back. */
  toastDrag: { response: 0.22, dampingFraction: 0.78 } satisfies SpringConfig,
} as const;

/** Spring-like cubic-bezier curves for compositor-driven CSS entrances. */
export const MOTION_EASE = {
  /** Same Apple curve as CHROME_TRANSITION: single-direction ease-out, no S-loop. */
  chrome: "cubic-bezier(0.32, 0.72, 0, 1)",
  enter: "cubic-bezier(0.22, 1.32, 0.36, 1)",
  stagger: "cubic-bezier(0.2, 1.45, 0.36, 1)",
  exit: "cubic-bezier(0.32, 0.72, 0, 1)",
} as const;

/** Evaluates a CSS cubic-bezier(x1, y1, x2, y2) timing function at input t ∈ [0,1]. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const ax = 3 * x1 - 3 * x2 + 1;
  const bx = 3 * x2 - 6 * x1;
  const cx = 3 * x1;
  const ay = 3 * y1 - 3 * y2 + 1;
  const by = 3 * y2 - 6 * y1;
  const cy = 3 * y1;
  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;
  const slopeX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;

  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let u = t;
    for (let i = 0; i < 8; i++) {
      const err = sampleX(u) - t;
      if (Math.abs(err) < 1e-6) return sampleY(u);
      const slope = slopeX(u);
      if (Math.abs(slope) < 1e-6) break;
      u -= err / slope;
      if (u < 0 || u > 1) {
        u = -1;
        break;
      }
    }
    if (u < 0 || u > 1) {
      let lo = 0;
      let hi = 1;
      u = t;
      for (let i = 0; i < 20; i++) {
        const x = sampleX(u);
        if (Math.abs(x - t) < 1e-6) break;
        if (x < t) lo = u;
        else hi = u;
        u = (lo + hi) / 2;
      }
    }
    return sampleY(u);
  };
}

/** Same curve as MOTION_EASE.chrome / CHROME_TRANSITION. */
export const easeChrome = cubicBezier(0.32, 0.72, 0, 1);

/** Standard CSS `ease-out`: leaves immediately, settles softly — for in-place view switches. */
export const easeOut = cubicBezier(0, 0, 0.58, 1);

export type EaseFn = (t: number) => number;

/** Symmetric S-curve for interruptible in-place transitions (zero velocity at both ends). */
export const easeInOutCubic: EaseFn = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export interface Tween {
  value: number;
  from: number;
  to: number;
  start: number;
  duration: number;
  ease: EaseFn;
}

export function createTween(initial: number, ease: EaseFn = easeChrome): Tween {
  return { value: initial, from: initial, to: initial, start: 0, duration: 0, ease };
}

/** Interruptible retarget from the current value — no jump when toggled mid-flight. */
export function retargetTween(tween: Tween, to: number, now: number, duration: number): void {
  tween.from = tween.value;
  tween.to = to;
  tween.start = now;
  tween.duration = Math.max(1, duration);
}

/**
 * Advances EVERY tween on every frame (never short-circuits on the first running tween).
 * Returns true once all tweens have settled.
 */
export function sampleTweensFrame(tweens: readonly Tween[], now: number): boolean {
  let done = true;
  for (const tween of tweens) {
    if (tween.duration <= 0 || tween.value === tween.to) {
      tween.value = tween.to;
      // Retargeted to where it already sits: retire the tween so callers that
      // treat `duration > 0` as "still animating" stop scheduling frames.
      tween.duration = 0;
      continue;
    }
    const t = Math.min(1, Math.max(0, (now - tween.start) / tween.duration));
    tween.value = tween.from + (tween.to - tween.from) * tween.ease(t);
    if (t >= 1) {
      tween.value = tween.to;
      tween.duration = 0;
    } else {
      done = false;
    }
  }
  return done;
}

/** Card-dismissal choreography reused by Home, Trash, useGridFlow and the dock. */

/** Matches the card-exit duration consumed by both useGridFlow and Home's removal timer. */
export const CARD_EXIT_DURATION_MS = 200;
/** Downward drift in px over the exit (4px grid). */
export const CARD_EXIT_DRIFT_Y = 8;
/** Final scale at full exit progress (subtle, centred on the card frame). */
export const CARD_EXIT_END_SCALE = 0.96;

export function cardExitDurationMs(): number {
  const reduced =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  return reduced ? 0 : CARD_EXIT_DURATION_MS;
}

export interface CardExitVisual {
  offsetY: number;
  scale: number;
  opacity: number;
}

/** Pure mapping from dismissal progress (0 = resting, 1 = gone) to visual offsets. */
export function cardExitVisual(progress: number): CardExitVisual {
  const p = Math.min(1, Math.max(0, progress));
  return {
    offsetY: CARD_EXIT_DRIFT_Y * p,
    scale: 1 - (1 - CARD_EXIT_END_SCALE) * p,
    opacity: 1 - p,
  };
}
