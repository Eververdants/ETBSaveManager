import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { MODAL_EXIT_MS } from "@/components/layout/chromeLayout";

export interface ModalPresence {
  /** Whether the portal stays mounted (including during its exit transition). */
  mounted: boolean;
  /** Target visual state; drives data-state="open" | "closed" on the overlay. */
  open: boolean;
  /** Attach to the overlay element so the hook can commit its closed first frame. */
  rootRef: RefObject<HTMLDivElement | null>;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/**
 * Keeps a modal mounted through its exit transition and reverses cleanly when
 * `visible` toggles mid-flight (no keyframe restarts, no stuck timers).
 */
export function useModalPresence(visible: boolean, exitDurationMs = MODAL_EXIT_MS): ModalPresence {
  const [mounted, setMounted] = useState(visible);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | undefined>(undefined);

  const clearTimer = () => {
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
  };

  useLayoutEffect(() => {
    if (visible) {
      clearTimer();
      if (!mounted) setMounted(true);
      else if (!open) setOpen(true);
      return;
    }

    if (!mounted) return;
    setOpen(false);
    clearTimer();
    const duration = prefersReducedMotion() ? 0 : exitDurationMs;
    if (duration <= 0) {
      setMounted(false);
      return;
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = undefined;
      setMounted(false);
    }, duration);
  }, [visible, mounted, open, exitDurationMs]);

  // After the first closed portal commit, force a style flush so the browser has
  // a real starting value to transition from, then flip to open before paint.
  useLayoutEffect(() => {
    if (visible && mounted && !open) {
      if (rootRef.current) void rootRef.current.offsetWidth;
      setOpen(true);
    }
  }, [visible, mounted, open]);

  useEffect(() => clearTimer, []);

  return { mounted: mounted || visible, open: open && visible, rootRef };
}
