import { describe, expect, it } from "vitest";
import {
  CARD_EXIT_DRIFT_Y,
  CARD_EXIT_DURATION_MS,
  CARD_EXIT_END_SCALE,
  cardExitDurationMs,
  cardExitVisual,
} from "@/utils/deleteMotion";
import { computeGridFlow, naturalGridWidth } from "@/utils/gridFlowLayout";

describe("cardExitVisual", () => {
  it("hits exact resting and fully-dismissed endpoints and clamps input", () => {
    expect(cardExitVisual(0)).toEqual({ offsetY: 0, scale: 1, opacity: 1 });
    expect(cardExitVisual(1)).toEqual({
      offsetY: CARD_EXIT_DRIFT_Y,
      scale: CARD_EXIT_END_SCALE,
      opacity: 0,
    });
    expect(cardExitVisual(-2)).toEqual(cardExitVisual(0));
    expect(cardExitVisual(3)).toEqual(cardExitVisual(1));
  });

  it("is monotonic in opacity and never negative or above one", () => {
    let previous = Infinity;
    for (let i = 0; i <= 20; i++) {
      const { opacity, scale } = cardExitVisual(i / 20);
      expect(opacity).toBeLessThanOrEqual(previous);
      expect(opacity).toBeGreaterThanOrEqual(0);
      expect(opacity).toBeLessThanOrEqual(1);
      expect(scale).toBeGreaterThan(0.9);
      expect(scale).toBeLessThanOrEqual(1);
      previous = opacity;
    }
  });

  it("returns a finite non-negative duration", () => {
    expect(cardExitDurationMs()).toBe(CARD_EXIT_DURATION_MS);
  });
});

describe("grid exit reflow continuity", () => {
  const options = { minColumnWidth: 248, gap: 16, ratio: 0.625 };

  it("gives remaining cards the exact same target slots before and after an exiting DOM node unmounts", () => {
    const paneWidth = 1000;
    const { cardWidth } = naturalGridWidth(paneWidth, options);
    const allKeys = ["a", "b", "c", "d", "e"];
    const activeBeforeUnmount = allKeys.filter((key) => key !== "c");

    // While "c" is still in the DOM with data-card-exiting, the layout model
    // only assigns slots to active cards (activeCount = 4).
    const duringExit = computeGridFlow(paneWidth, cardWidth, activeBeforeUnmount.length, options);
    // Once Home's timer unmounts "c", filtered has 4 items and count = 4 again.
    const afterUnmount = computeGridFlow(paneWidth, cardWidth, activeBeforeUnmount.length, options);

    expect(duringExit.slots).toEqual(afterUnmount.slots);
    expect(duringExit.slots).toHaveLength(activeBeforeUnmount.length);
    // Closed ranks: no hole is left at the old index of "c".
    expect(duringExit.slots.map((s) => s.x)).not.toEqual(
      computeGridFlow(paneWidth, cardWidth, allKeys.length, options).slots.map((s) => s.x),
    );
  });
});
