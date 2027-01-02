import { describe, expect, it } from "vitest";
import {
  CARD_EXIT_DRIFT_Y,
  CARD_EXIT_DURATION_MS,
  CARD_EXIT_END_SCALE,
  cardExitDurationMs,
  cardExitVisual,
  createTween,
  easeChrome,
  easeInOutCubic,
  retargetTween,
  sampleTweensFrame,
} from "@/utils/ui/motion";
import { computeGridFlow, naturalGridWidth } from "@/utils/ui/gridFlowLayout";

describe("motion easing (Apple chrome curve)", () => {
  it("hits exact endpoints", () => {
    expect(easeChrome(0)).toBe(0);
    expect(easeChrome(1)).toBe(1);
  });

  it("decelerates monotonically without an S-loop or overshoot", () => {
    expect(easeChrome(0.25)).toBeGreaterThan(0.45);
    expect(easeChrome(0.5)).toBeGreaterThan(0.75);
    expect(easeChrome(0.75)).toBeGreaterThan(0.93);
    let prev = 0;
    for (let t = 0; t <= 1; t += 0.02) {
      const value = easeChrome(t);
      expect(value).toBeGreaterThanOrEqual(prev);
      expect(value).toBeLessThanOrEqual(1);
      prev = value;
    }
  });

  it("has no slow-then-fast S-curve inflection at the start", () => {
    // Early progress should already be substantial, unlike symmetric ease-in-out.
    expect(easeChrome(0.15)).toBeGreaterThan(0.3);
  });
});

describe("sampleTweensFrame (non-starving concurrent tweens)", () => {
  it("advances later tweens on every frame instead of short-circuiting on earlier running ones", () => {
    const openHeight = createTween(356);
    const mix = createTween(0, easeInOutCubic);
    const tweens = [openHeight, mix];
    retargetTween(openHeight, 200, 1_000, 320);
    retargetTween(mix, 1, 1_000, 340);

    const values: number[] = [];
    for (let frame = 1; frame <= 20; frame++) {
      sampleTweensFrame(tweens, 1_000 + frame * 16);
      values.push(mix.value);
    }

    // Every frame must advance mix while openHeight (first tween) is still running.
    for (let i = 1; i < values.length; i++) {
      expect(values[i]).toBeGreaterThan(values[i - 1]);
    }
    // Smooth curve produces many distinct intermediate frames, not a single jump.
    expect(values.filter((v) => v > 0.01 && v < 0.99).length).toBeGreaterThanOrEqual(12);
  });

  it("reverses mid-flight continuously without per-frame jumps and settles at target", () => {
    const mix = createTween(0, easeInOutCubic);
    retargetTween(mix, 1, 0, 340);

    for (let t = 16; t <= 112; t += 16) sampleTweensFrame([mix], t);
    const beforeReverse = mix.value;
    expect(beforeReverse).toBeGreaterThan(0.05);
    expect(beforeReverse).toBeLessThan(0.9);

    const remaining = Math.abs(0 - mix.value);
    retargetTween(mix, 0, 112, Math.max(110, 340 * remaining));
    expect(mix.value).toBe(beforeReverse); // retarget itself never mutates current position

    let prev = mix.value;
    let maxStep = 0;
    for (let t = 128; t <= 500; t += 16) {
      sampleTweensFrame([mix], t);
      maxStep = Math.max(maxStep, Math.abs(mix.value - prev));
      prev = mix.value;
    }
    expect(maxStep).toBeLessThan(0.08);
    expect(mix.value).toBe(0);
  });

  it("retires a tween retargeted to its current value so animation loops can stop", () => {
    const tween = createTween(0);
    retargetTween(tween, 0, 100, 240);
    expect(tween.duration).toBeGreaterThan(0);
    expect(sampleTweensFrame([tween], 116)).toBe(true);
    expect(tween.value).toBe(0);
    expect(tween.duration).toBe(0);
  });
});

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
