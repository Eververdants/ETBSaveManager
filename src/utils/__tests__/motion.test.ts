import { describe, expect, it } from "vitest";
import { easeChrome } from "@/utils/motion";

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
