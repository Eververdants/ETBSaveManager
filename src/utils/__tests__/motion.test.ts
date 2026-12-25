import { describe, expect, it } from "vitest";
import { easeInOut, easeOut } from "@/utils/motion";

describe("motion easing", () => {
  it("hits exact endpoints", () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
  });

  it("launches fast and glides into place (pronounced ease-out, no overshoot)", () => {
    expect(easeOut(0.25)).toBeGreaterThan(0.6);
    expect(easeOut(0.5)).toBeGreaterThan(0.85);
    expect(easeOut(0.75)).toBeGreaterThan(0.96);
    for (let t = 0; t <= 1; t += 0.05) {
      expect(easeOut(t)).toBeGreaterThanOrEqual(0);
      expect(easeOut(t)).toBeLessThanOrEqual(1);
    }
  });

  it("is monotonically non-decreasing", () => {
    let prev = 0;
    for (let t = 0; t <= 1; t += 0.02) {
      const value = easeOut(t);
      expect(value).toBeGreaterThanOrEqual(prev);
      prev = value;
    }
  });
});

describe("motion easing (Apple ease-in-out)", () => {
  it("hits exact endpoints and midpoint", () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(0.5)).toBeCloseTo(0.5, 5);
    expect(easeInOut(1)).toBe(1);
  });

  it("is slow at both ends and fast in the middle (S-curve, no overshoot)", () => {
    expect(easeInOut(0.25)).toBeLessThan(0.2);
    expect(easeInOut(0.75)).toBeGreaterThan(0.8);
    expect(easeInOut(0.75) - easeInOut(0.25)).toBeGreaterThan(0.6);
    expect(easeInOut(0.75) - easeInOut(0.5)).toBeLessThan(easeInOut(0.625) - easeInOut(0.375));
    for (let t = 0; t <= 1; t += 0.05) {
      expect(easeInOut(t)).toBeGreaterThanOrEqual(0);
      expect(easeInOut(t)).toBeLessThanOrEqual(1);
    }
  });
});
