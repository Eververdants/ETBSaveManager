import type { SpringConfig } from "@/utils/springMotion";

/**
 * Shared SwiftUI-style motion tokens so archive cards, chrome and search surfaces
 * all settle with the same physical character (gentle overshoot, never floaty).
 */
export const MOTION_SPRING = {
  /** Layout: tracks chrome transitions with a restrained spring settle (~0.5% overshoot). */
  calm: { response: 0.26, dampingFraction: 0.82 } satisfies SpringConfig,
  /** Search capsule morph: direct spring settle (~0.45% overshoot, 0.40s), matching card spatial feel. */
  morph: { response: 0.22, dampingFraction: 0.82 } satisfies SpringConfig,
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
  enter: "cubic-bezier(0.22, 1.32, 0.36, 1)",
  stagger: "cubic-bezier(0.2, 1.45, 0.36, 1)",
  exit: "cubic-bezier(0.32, 0.72, 0, 1)",
} as const;
