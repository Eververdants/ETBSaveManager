import { useCallback, useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import {
  advanceSpring,
  createSpring,
  isSpringSettled,
  setSpringTarget,
  snapSpring,
  type SpringConfig,
  type SpringValue,
} from "@/utils/springMotion";

export interface CardMotionRefs {
  rootRef: RefObject<HTMLElement | null>;
  tiltRef: RefObject<HTMLDivElement | null>;
  imageRef: RefObject<HTMLImageElement | null>;
  sheenRef: RefObject<HTMLDivElement | null>;
}

export interface CardMotionHandlers {
  onPointerEnter: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerLeave: () => void;
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
}

// SwiftUI-style spring parameters: gentle spatial overshoot for tilt, calm settle for lift.
const HOVER_SPRING: SpringConfig = { response: 0.36, dampingFraction: 0.84 };
const TILT_SPRING: SpringConfig = { response: 0.3, dampingFraction: 0.76 };
const PRESS_SPRING: SpringConfig = { response: 0.22, dampingFraction: 0.68 };

/**
 * Drives 3D hover lift, pointer tilt, cover parallax and glass-sheet depth via
 * interruptible damped springs. All DOM writes happen inside rAF with zero React
 * re-renders, and the frame loop shuts itself off once every spring settles.
 */
export function useCardSpringMotion(): CardMotionRefs & { handlers: CardMotionHandlers } {
  const rootRef = useRef<HTMLElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);

  const stateRef = useRef<{
    hover: SpringValue;
    nx: SpringValue;
    ny: SpringValue;
    press: SpringValue;
    rafId: number | null;
    lastTime: number;
    hovering: boolean;
  } | null>(null);

  const getState = () => {
    if (!stateRef.current) {
      stateRef.current = {
        hover: createSpring(0, HOVER_SPRING),
        nx: createSpring(0, TILT_SPRING),
        ny: createSpring(0, TILT_SPRING),
        press: createSpring(0, PRESS_SPRING),
        rafId: null,
        lastTime: 0,
        hovering: false,
      };
    }
    return stateRef.current;
  };

  const applyFrame = useCallback(() => {
    const s = getState();
    const h = s.hover.value;
    const x = s.nx.value;
    const y = s.ny.value;
    const p = s.press.value;
    const active = h > 0.002 || Math.abs(x) > 0.002 || Math.abs(y) > 0.002 || p > 0.002;

    const tilt = tiltRef.current;
    if (tilt) {
      const liftY = -6 * h;
      const scale = 1 + 0.018 * h - 0.036 * p;
      const rx = -y * 4.2 * h;
      const ry = x * 5.2 * h;
      tilt.style.willChange = active ? "transform" : "auto";
      tilt.style.transform = active
        ? `translate3d(0, ${liftY.toFixed(2)}px, 0) scale(${scale.toFixed(4)}) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg)`
        : "none";
    }

    const img = imageRef.current;
    if (img) {
      img.style.transform =
        active && h > 0.0005
          ? `translate3d(${(-x * 5.5 * h).toFixed(2)}px, ${(-y * 4.5 * h).toFixed(2)}px, 0) scale(${(1.04 + 0.05 * h).toFixed(4)})`
          : "scale(1.04)";
    }

    const sheen = sheenRef.current;
    if (sheen) {
      sheen.style.opacity = (Math.max(0, Math.min(1, h)) * 0.9).toFixed(3);
    }
  }, []);

  const stopLoop = useCallback(() => {
    const s = getState();
    if (s.rafId !== null) {
      cancelAnimationFrame(s.rafId);
      s.rafId = null;
    }
    s.lastTime = 0;
  }, []);

  const startLoop = useCallback(() => {
    const s = getState();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      snapSpring(s.hover, s.hover.target);
      snapSpring(s.nx, s.nx.target);
      snapSpring(s.ny, s.ny.target);
      snapSpring(s.press, s.press.target);
      applyFrame();
      return;
    }
    if (s.rafId !== null) return;

    const tick = (now: number) => {
      const dt = s.lastTime > 0 ? (now - s.lastTime) / 1000 : 1 / 60;
      s.lastTime = now;
      advanceSpring(s.hover, dt);
      advanceSpring(s.nx, dt);
      advanceSpring(s.ny, dt);
      advanceSpring(s.press, dt);
      applyFrame();

      if (
        isSpringSettled(s.hover) &&
        isSpringSettled(s.nx, 0.001) &&
        isSpringSettled(s.ny, 0.001) &&
        isSpringSettled(s.press)
      ) {
        snapSpring(s.hover);
        snapSpring(s.nx);
        snapSpring(s.ny);
        snapSpring(s.press);
        applyFrame();
        s.rafId = null;
        s.lastTime = 0;
        return;
      }
      s.rafId = requestAnimationFrame(tick);
    };
    s.rafId = requestAnimationFrame(tick);
  }, [applyFrame]);

  useEffect(() => stopLoop, [stopLoop]);

  const updatePointer = (e: ReactPointerEvent<HTMLElement>) => {
    const root = rootRef.current;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    setSpringTarget(getState().nx, Math.max(-1, Math.min(1, (px / rect.width - 0.5) * 2)));
    setSpringTarget(getState().ny, Math.max(-1, Math.min(1, (py / rect.height - 0.5) * 2)));
    const sheen = sheenRef.current;
    if (sheen) {
      sheen.style.setProperty("--mx", `${px.toFixed(1)}px`);
      sheen.style.setProperty("--my", `${py.toFixed(1)}px`);
    }
  };

  const isFromButton = (e: ReactPointerEvent<HTMLElement>) => (e.target as HTMLElement).closest("button") !== null;

  const handlers: CardMotionHandlers = {
    onPointerEnter: (e) => {
      if (e.pointerType === "touch" || isFromButton(e)) return;
      const s = getState();
      s.hovering = true;
      setSpringTarget(s.hover, 1);
      updatePointer(e);
      startLoop();
    },
    onPointerMove: (e) => {
      if (e.pointerType === "touch") return;
      const s = getState();
      if (!s.hovering) {
        s.hovering = true;
        setSpringTarget(s.hover, 1);
      }
      updatePointer(e);
      startLoop();
    },
    onPointerLeave: () => {
      const s = getState();
      s.hovering = false;
      setSpringTarget(s.hover, 0);
      setSpringTarget(s.nx, 0);
      setSpringTarget(s.ny, 0);
      setSpringTarget(s.press, 0);
      startLoop();
    },
    onPointerDown: (e) => {
      if (e.button !== 0 || e.pointerType === "touch" || isFromButton(e)) return;
      setSpringTarget(getState().press, 1);
      startLoop();
    },
    onPointerUp: () => {
      setSpringTarget(getState().press, 0);
      startLoop();
    },
    onPointerCancel: () => {
      setSpringTarget(getState().press, 0);
      startLoop();
    },
  };

  return { rootRef, tiltRef, imageRef, sheenRef, handlers };
}
