/** Shared card-dismissal choreography constants and pure curve mapping. */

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
