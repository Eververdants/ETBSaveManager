/**
 * Frame-rate independent damped spring integrator for interruptible UI motion.
 * Parameters follow the SwiftUI-style response / dampingFraction model (mass = 1).
 */
export interface SpringConfig {
  /** Approximate response time in seconds (smaller = snappier). */
  response: number;
  /** 1 = critically damped (no overshoot); ~0.85 gives a subtle Apple-like settle. */
  dampingFraction: number;
}

export interface SpringValue {
  value: number;
  velocity: number;
  target: number;
  readonly stiffness: number;
  readonly damping: number;
}

const MAX_SUBSTEP = 1 / 240;

export function createSpring(initialValue: number, config: SpringConfig): SpringValue {
  const omega = (2 * Math.PI) / config.response;
  return {
    value: initialValue,
    velocity: 0,
    target: initialValue,
    stiffness: omega * omega,
    damping: 2 * config.dampingFraction * omega,
  };
}

export function setSpringTarget(spring: SpringValue, target: number): void {
  spring.target = target;
}

export function snapSpring(spring: SpringValue, value: number = spring.target): void {
  spring.value = value;
  spring.target = value;
  spring.velocity = 0;
}

/** Advances the spring by dt seconds using small fixed substeps for stability. */
export function advanceSpring(spring: SpringValue, dtSeconds: number): void {
  const dt = Math.min(Math.max(dtSeconds, 0), 0.05);
  if (dt === 0) return;
  const steps = Math.max(1, Math.ceil(dt / MAX_SUBSTEP));
  const stepDt = dt / steps;

  for (let i = 0; i < steps; i++) {
    const force = -spring.stiffness * (spring.value - spring.target) - spring.damping * spring.velocity;
    spring.velocity += force * stepDt;
    spring.value += spring.velocity * stepDt;
  }
}

export function isSpringSettled(spring: SpringValue, epsilon = 0.0005): boolean {
  return Math.abs(spring.value - spring.target) <= epsilon && Math.abs(spring.velocity) <= epsilon;
}
