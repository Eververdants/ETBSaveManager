import { describe, expect, it } from "vitest";
import { easeOut } from "@/utils/motion";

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
