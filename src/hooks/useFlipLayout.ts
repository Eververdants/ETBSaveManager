import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

interface Position {
  left: number;
  top: number;
}

const FLIP_ID = "archive-flip";
const ENTER_ID = "archive-enter";

function measureItems(container: HTMLElement): Map<string, Position> {
  const map = new Map<string, Position>();
  container.querySelectorAll<HTMLElement>("[data-archive-id]").forEach((el) => {
    map.set(el.dataset.archiveId!, { left: el.offsetLeft, top: el.offsetTop });
  });
  return map;
}

/**
 * Smoothly glides retained grid cards between layout positions (FLIP) whenever
 * `deps` change, using compositor-driven Web Animations with a spring-like curve.
 */
export function useFlipLayout(containerRef: RefObject<HTMLElement | null>, deps: readonly unknown[]): void {
  const positionsRef = useRef<Map<string, Position>>(new Map());
  const mountedRef = useRef(false);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = measureItems(container);

    if (mountedRef.current && !reduced) {
      container.querySelectorAll<HTMLElement>("[data-archive-id]").forEach((el) => {
        const prev = positionsRef.current.get(el.dataset.archiveId!);
        if (!prev) return;
        const dx = prev.left - el.offsetLeft;
        const dy = prev.top - el.offsetTop;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

        // Finish any in-flight entrance cleanly so transforms never stack.
        el.getAnimations().forEach((anim) => {
          if (anim.id === ENTER_ID) anim.finish();
          else if (anim.id === FLIP_ID) anim.cancel();
        });

        el.animate([{ transform: `translate3d(${dx}px, ${dy}px, 0)` }, { transform: "translate3d(0px, 0px, 0)" }], {
          id: FLIP_ID,
          duration: 460,
          easing: "cubic-bezier(0.2, 1.12, 0.32, 1)",
        });
      });
    }

    positionsRef.current = next;
    mountedRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  // Keep baseline positions fresh when the viewport resizes without re-ordering.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        positionsRef.current = measureItems(container);
      });
    });
    ro.observe(container);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [containerRef]);
}
