import { useCallback, useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import {
  advanceSpring,
  createSpring,
  isSpringSettled,
  setSpringTarget,
  snapSpring,
  type SpringValue,
} from "@/utils/ui/spring";
import { MOTION_SPRING } from "@/utils/ui/motion";

export interface CardMotionRefs<TMedia extends HTMLElement = HTMLImageElement> {
  rootRef: RefObject<HTMLElement | null>;
  tiltRef: RefObject<HTMLDivElement | null>;
  imageRef: RefObject<TMedia | null>;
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

// SwiftUI-style spring tokens from the shared motion system.

/**
 * Drives 3D hover lift, pointer tilt, cover parallax and glass-sheet depth via
 * interruptible damped springs. All DOM writes happen inside rAF with zero React
 * re-renders, and the frame loop shuts itself off once every spring settles.
 *
 * Two hot-path rules keep this cheap on integrated GPUs:
 *  1. the card rect is measured once per hover gesture (invalidated on scroll or
 *     resize) instead of once per pointermove, so pointer events never force a
 *     synchronous layout flush against the transform writes of the same frame;
 *  2. the pointer-driven specular highlight is coalesced into the frame loop, so
 *     a 1000 Hz mouse cannot re-rasterise its gradient more than once a frame.
 * Every style write is also guarded by a value check, so steady frames do no work.
 */
export function useCardSpringMotion<TMedia extends HTMLElement = HTMLImageElement>(): CardMotionRefs<TMedia> & {
  handlers: CardMotionHandlers;
} {
  const rootRef = useRef<HTMLElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<TMedia>(null);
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

  /** Cached geometry for the current hover gesture. */
  const rectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  /** Latest pointer position in card-local space, flushed once per frame. */
  const pointerRef = useRef({ x: 0, y: 0, pending: false });
  /** Last values written to the DOM, so unchanged frames skip the style work. */
  const writtenRef = useRef({ tilt: "", willChange: "", image: "", sheen: "" });

  const getState = () => {
    if (!stateRef.current) {
      stateRef.current = {
        hover: createSpring(0, MOTION_SPRING.spatial),
        nx: createSpring(0, MOTION_SPRING.tilt),
        ny: createSpring(0, MOTION_SPRING.tilt),
        press: createSpring(0, MOTION_SPRING.press),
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
    const written = writtenRef.current;

    const tilt = tiltRef.current;
    if (tilt) {
      const wantWillChange = active ? "transform" : "auto";
      if (written.willChange !== wantWillChange) {
        tilt.style.willChange = wantWillChange;
        written.willChange = wantWillChange;
      }
      const liftY = -6 * h;
      const scale = 1 + 0.018 * h - 0.036 * p;
      const rx = -y * 4.2 * h;
      const ry = x * 5.2 * h;
      const transform = active
        ? `translate3d(0, ${liftY.toFixed(2)}px, 0) scale(${scale.toFixed(4)}) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg)`
        : "none";
      if (written.tilt !== transform) {
        tilt.style.transform = transform;
        written.tilt = transform;
      }
    }

    const img = imageRef.current;
    if (img) {
      const transform =
        active && h > 0.0005
          ? `translate3d(${(-x * 5.5 * h).toFixed(2)}px, ${(-y * 4.5 * h).toFixed(2)}px, 0) scale(${(1.04 + 0.05 * h).toFixed(4)})`
          : "scale(1.04)";
      if (written.image !== transform) {
        img.style.transform = transform;
        written.image = transform;
      }
    }

    const sheen = sheenRef.current;
    if (sheen) {
      const opacity = (Math.max(0, Math.min(1, h)) * 0.9).toFixed(3);
      if (written.sheen !== opacity) {
        sheen.style.opacity = opacity;
        written.sheen = opacity;
      }
      const pointer = pointerRef.current;
      if (pointer.pending) {
        sheen.style.setProperty("--mx", `${pointer.x.toFixed(1)}px`);
        sheen.style.setProperty("--my", `${pointer.y.toFixed(1)}px`);
        pointer.pending = false;
      }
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

  // Geometry only changes when the card moves under a stationary cursor.
  useEffect(() => {
    const invalidate = () => {
      rectRef.current = null;
    };
    window.addEventListener("scroll", invalidate, true);
    window.addEventListener("resize", invalidate);
    return () => {
      window.removeEventListener("scroll", invalidate, true);
      window.removeEventListener("resize", invalidate);
    };
  }, []);

  useEffect(() => stopLoop, [stopLoop]);

  const updatePointer = (e: ReactPointerEvent<HTMLElement>) => {
    const root = rootRef.current;
    if (!root) return;
    let rect = rectRef.current;
    if (!rect) {
      const measured = root.getBoundingClientRect();
      if (measured.width <= 0 || measured.height <= 0) {
        rectRef.current = null;
        return;
      }
      rect = { left: measured.left, top: measured.top, width: measured.width, height: measured.height };
      rectRef.current = rect;
    }
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    setSpringTarget(getState().nx, Math.max(-1, Math.min(1, (px / rect.width - 0.5) * 2)));
    setSpringTarget(getState().ny, Math.max(-1, Math.min(1, (py / rect.height - 0.5) * 2)));
    const pointer = pointerRef.current;
    pointer.x = px;
    pointer.y = py;
    pointer.pending = true;
  };

  const isFromButton = (e: ReactPointerEvent<HTMLElement>) => (e.target as HTMLElement).closest("button") !== null;

  const handlers: CardMotionHandlers = {
    onPointerEnter: (e) => {
      if (e.pointerType === "touch" || isFromButton(e)) return;
      const s = getState();
      s.hovering = true;
      rectRef.current = null;
      setSpringTarget(s.hover, 1);
      updatePointer(e);
      startLoop();
    },
    onPointerMove: (e) => {
      if (e.pointerType === "touch") return;
      const s = getState();
      if (!s.hovering) {
        s.hovering = true;
        rectRef.current = null;
        setSpringTarget(s.hover, 1);
      }
      updatePointer(e);
      startLoop();
    },
    onPointerLeave: () => {
      const s = getState();
      s.hovering = false;
      rectRef.current = null;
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
