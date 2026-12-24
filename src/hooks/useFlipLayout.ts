import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { MOTION_SPRING } from "@/utils/motion";
import {
  advanceSpring,
  createSpring,
  isSpringSettled,
  setSpringTarget,
  snapSpring,
  type SpringValue,
} from "@/utils/springMotion";

interface LayoutRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface LayoutSprings {
  el: HTMLElement;
  layout: LayoutRect;
  left: SpringValue;
  top: SpringValue;
  width: SpringValue;
  height: SpringValue;
  opacity: SpringValue;
  delayUntil: number;
}

const ENTRY_OFFSET = 18;
const ENTRY_SCALE = 0.95;
const STAGGER_MS = 24;

function readRect(el: HTMLElement): LayoutRect {
  return {
    left: el.offsetLeft,
    top: el.offsetTop,
    width: el.offsetWidth,
    height: el.offsetHeight,
  };
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Smoothly animates grid layout changes (sidebar expand/collapse, window resize,
 * sorting, filtering) with damped springs. Visual rects chase the real CSS layout
 * rects via translate3d + scale on the outer card, so column-count jumps never
 * teleport or resize cards abruptly. Also owns staggered spring entrance.
 */
export function useFlipLayout(containerRef: RefObject<HTMLElement | null>, deps: readonly unknown[]): void {
  const statesRef = useRef<Map<string, LayoutSprings>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef(0);

  function createState(el: HTMLElement, layout: LayoutRect, delayUntil: number): LayoutSprings {
    const reduced = reducedMotion();
    const initial: LayoutRect = reduced
      ? layout
      : {
          left: layout.left,
          top: layout.top + ENTRY_OFFSET,
          width: layout.width * ENTRY_SCALE,
          height: layout.height * ENTRY_SCALE,
        };
    const state: LayoutSprings = {
      el,
      layout,
      left: createSpring(initial.left, MOTION_SPRING.calm),
      top: createSpring(initial.top, MOTION_SPRING.calm),
      width: createSpring(initial.width, MOTION_SPRING.calm),
      height: createSpring(initial.height, MOTION_SPRING.calm),
      opacity: createSpring(reduced ? 1 : 0, MOTION_SPRING.fade),
      delayUntil,
    };
    // createSpring() initializes target = initial; explicitly retarget to the
    // final layout so newly mounted cards always animate to opacity 1.
    setSpringTarget(state.left, layout.left);
    setSpringTarget(state.top, layout.top);
    setSpringTarget(state.width, layout.width);
    setSpringTarget(state.height, layout.height);
    setSpringTarget(state.opacity, 1);
    return state;
  }

  function applyFrame(): void {
    for (const state of statesRef.current.values()) {
      const { el, layout } = state;
      const dx = state.left.value - layout.left;
      const dy = state.top.value - layout.top;
      const sx = layout.width > 0 ? state.width.value / layout.width : 1;
      const sy = layout.height > 0 ? state.height.value / layout.height : 1;
      const moved = Math.abs(dx) > 0.15 || Math.abs(dy) > 0.15 || Math.abs(sx - 1) > 0.001 || Math.abs(sy - 1) > 0.001;
      if (moved) {
        el.style.transformOrigin = "top left";
        el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      } else {
        el.style.transform = "";
        el.style.transformOrigin = "";
      }
      const op = state.opacity.value;
      el.style.opacity = op < 0.999 ? Math.max(0, op).toFixed(3) : "";
    }
  }

  function ensureLoop(): void {
    if (rafRef.current !== null) return;
    const tick = (now: number) => {
      const dt = lastTimeRef.current > 0 ? (now - lastTimeRef.current) / 1000 : 1 / 60;
      lastTimeRef.current = now;

      // Re-measure every frame so continuous width changes from the chrome
      // transition are tracked without waiting on ResizeObserver latency.
      const container = containerRef.current;
      if (container) {
        container.querySelectorAll<HTMLElement>("[data-archive-id]").forEach((el) => {
          const state = statesRef.current.get(el.dataset.archiveId ?? "");
          if (state) state.layout = readRect(el);
        });
      }

      let running = false;
      for (const state of statesRef.current.values()) {
        if (now < state.delayUntil) {
          running = true;
          continue;
        }
        advanceSpring(state.left, dt);
        advanceSpring(state.top, dt);
        advanceSpring(state.width, dt);
        advanceSpring(state.height, dt);
        advanceSpring(state.opacity, dt);
        if (
          !isSpringSettled(state.left, 0.1) ||
          !isSpringSettled(state.top, 0.1) ||
          !isSpringSettled(state.width, 0.1) ||
          !isSpringSettled(state.height, 0.1) ||
          !isSpringSettled(state.opacity, 0.001)
        ) {
          running = true;
        } else {
          snapSpring(state.left);
          snapSpring(state.top);
          snapSpring(state.width);
          snapSpring(state.height);
          snapSpring(state.opacity);
        }
      }
      applyFrame();

      if (running) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        lastTimeRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  function sync(): void {
    const container = containerRef.current;
    if (!container) return;
    const reduced = reducedMotion();
    const now = performance.now();
    const states = statesRef.current;
    const seen = new Set<string>();

    container.querySelectorAll<HTMLElement>("[data-archive-id]").forEach((el, index) => {
      const id = el.dataset.archiveId;
      if (!id) return;
      seen.add(id);
      const layout = readRect(el);
      const state = states.get(id);
      if (!state) {
        states.set(id, createState(el, layout, reduced ? 0 : now + Math.min(index, 12) * STAGGER_MS));
      } else {
        state.el = el;
        state.layout = layout;
        setSpringTarget(state.left, layout.left);
        setSpringTarget(state.top, layout.top);
        setSpringTarget(state.width, layout.width);
        setSpringTarget(state.height, layout.height);
        setSpringTarget(state.opacity, 1);
      }
    });

    for (const id of Array.from(states.keys())) {
      if (!seen.has(id)) states.delete(id);
    }

    if (reduced) {
      for (const state of states.values()) {
        snapSpring(state.left);
        snapSpring(state.top);
        snapSpring(state.width);
        snapSpring(state.height);
        snapSpring(state.opacity);
      }
      applyFrame();
      return;
    }
    ensureLoop();
  }

  useLayoutEffect(() => {
    sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  // Re-run on deps so the observer attaches once the grid actually mounts
  // (on first launch the store loads archives asynchronously).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => sync()) : null;
    ro?.observe(container);
    window.addEventListener("resize", sync);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef, ...deps]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    },
    [],
  );
}
