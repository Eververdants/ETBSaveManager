import type { SpringConfig } from "@/utils/springMotion";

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
} as const;

/** Spring-like cubic-bezier curves for compositor-driven CSS entrances. */
export const MOTION_EASE = {
  /** Apple UIKit/SwiftUI ease-in-out: slow start, fast middle, slow settle. */
  inOut: "cubic-bezier(0.42, 0, 0.58, 1)",
  /** Apple ease-out: fast launch, long deceleration, zero overshoot. */
  out: "cubic-bezier(0.22, 1, 0.36, 1)",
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

/** Same curve as MOTION_EASE.out: pronounced deceleration, no bounce. */
export const easeOut = cubicBezier(0.22, 1, 0.36, 1);

/** Same curve as MOTION_EASE.inOut: classic Apple slow-fast-slow S-curve. */
export const easeInOut = cubicBezier(0.42, 0, 0.58, 1);
