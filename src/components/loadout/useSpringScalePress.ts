import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import {
  advanceSpring,
  createSpring,
  isSpringSettled,
  setSpringTarget,
  snapSpring,
  type SpringValue,
} from "@/utils/springMotion";

const PRESS_SPRING = { response: 0.28, dampingFraction: 0.6 };

/**
 * Velocity-preserving damped spring press for small cards/tiles.
 * Press compresses to 0.88; release springs back to 1 with a visible overshoot
 * before settling. Rapid taps reverse from current value & velocity.
 */
export function useSpringScalePress() {
  const ref = useRef<HTMLButtonElement | null>(null);
  const stateRef = useRef<{
    spring: SpringValue;
    rafId: number | null;
    lastTime: number;
  } | null>(null);

  const getState = () => {
    if (!stateRef.current) {
      stateRef.current = {
        spring: createSpring(1, PRESS_SPRING),
        rafId: null,
        lastTime: 0,
      };
    }
    return stateRef.current;
  };

  const apply = useCallback(() => {
    const el = ref.current;
    const s = stateRef.current?.spring;
    if (!el || !s) return;
    el.style.transform = `scale(${s.value.toFixed(4)})`;
  }, []);

  const stopLoop = useCallback(() => {
    const st = stateRef.current;
    if (st && st.rafId !== null) {
      cancelAnimationFrame(st.rafId);
      st.rafId = null;
      st.lastTime = 0;
    }
  }, []);

  const startLoop = useCallback(() => {
    const st = getState();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      snapSpring(st.spring, st.spring.target);
      apply();
      return;
    }
    if (st.rafId !== null) return;
    const tick = (now: number) => {
      const dt = st.lastTime > 0 ? (now - st.lastTime) / 1000 : 1 / 60;
      st.lastTime = now;
      advanceSpring(st.spring, dt);
      apply();
      if (isSpringSettled(st.spring, 0.0008)) {
        snapSpring(st.spring);
        apply();
        st.rafId = null;
        st.lastTime = 0;
        if (ref.current) ref.current.style.willChange = "auto";
        return;
      }
      st.rafId = requestAnimationFrame(tick);
    };
    if (ref.current) ref.current.style.willChange = "transform";
    st.rafId = requestAnimationFrame(tick);
  }, [apply]);

  useEffect(() => stopLoop, [stopLoop]);

  const release = () => {
    setSpringTarget(getState().spring, 1);
    startLoop();
  };

  return {
    ref,
    handlers: {
      onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
        if (e.button !== 0) return;
        setSpringTarget(getState().spring, 0.88);
        startLoop();
      },
      onPointerUp: release,
      onPointerCancel: release,
      onPointerLeave: release,
    },
  };
}
