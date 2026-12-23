import { describe, expect, it } from "vitest";
import { advanceSpring, createSpring, isSpringSettled, setSpringTarget, snapSpring } from "@/utils/springMotion";

const config = { response: 0.34, dampingFraction: 0.86 };

describe("springMotion", () => {
  it("converges to its target in roughly the response window", () => {
    const spring = createSpring(0, config);
    setSpringTarget(spring, 100);
    for (let i = 0; i < 120; i++) advanceSpring(spring, 1 / 120); // 1s
    expect(isSpringSettled(spring)).toBe(true);
    expect(Math.abs(spring.value - 100)).toBeLessThan(0.001);
  });

  it("keeps position and velocity continuous when retargeted mid-flight", () => {
    const spring = createSpring(0, config);
    setSpringTarget(spring, 100);
    for (let i = 0; i < 8; i++) advanceSpring(spring, 1 / 120);
    const positionBefore = spring.value;
    const velocityBefore = spring.velocity;
    expect(velocityBefore).toBeGreaterThan(0);

    setSpringTarget(spring, 0);
    expect(spring.value).toBe(positionBefore);
    expect(spring.velocity).toBe(velocityBefore);

    for (let i = 0; i < 180; i++) advanceSpring(spring, 1 / 120);
    expect(Math.abs(spring.value)).toBeLessThan(0.001);
  });

  it("produces only a restrained overshoot and snaps cleanly on demand", () => {
    const spring = createSpring(0, config);
    setSpringTarget(spring, 100);
    let peak = 0;
    for (let i = 0; i < 180; i++) {
      advanceSpring(spring, 1 / 120);
      peak = Math.max(peak, spring.value);
    }
    expect(peak).toBeGreaterThan(100);
    expect(peak).toBeLessThan(103);

    snapSpring(spring, 40);
    expect(spring).toMatchObject({ value: 40, target: 40, velocity: 0 });
  });
});
