import { useCallback, useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { MOTION_SPRING } from "@/utils/ui/motion";
import {
  advanceSpring,
  createSpring,
  isSpringSettled,
  setSpringTarget,
  snapSpring,
  type SpringValue,
} from "@/utils/ui/spring";
import { cn } from "@/utils/ui/format";
import Icon from "@/components/ui/Icon";

export interface SpringSegmentedOption<T extends string | number> {
  value: T;
  label: string;
  icon?: LucideIcon;
  leading?: ReactNode;
  badge?: ReactNode;
}

interface SpringSegmentedControlProps<T extends string | number> {
  options: readonly SpringSegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}

interface IndicatorState {
  x: SpringValue;
  width: SpringValue;
  rafId: number | null;
  lastTime: number;
  initialized: boolean;
}

/**
 * Spring-driven sliding highlight. Both position and width retarget from their
 * current value and keep velocity, so rapid taps reverse smoothly mid-flight.
 * Track group (12) = 4px inset + control (8) buttons/thumb.
 */
export default function SpringSegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  label,
  className,
}: SpringSegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const stateRef = useRef<IndicatorState | null>(null);
  const writtenRef = useRef({ transform: "", width: "" });

  const getState = useCallback((): IndicatorState => {
    if (!stateRef.current) {
      stateRef.current = {
        x: createSpring(0, MOTION_SPRING.calm),
        width: createSpring(0, MOTION_SPRING.calm),
        rafId: null,
        lastTime: 0,
        initialized: false,
      };
    }
    return stateRef.current;
  }, []);

  const applyThumb = useCallback(() => {
    const state = stateRef.current;
    const thumb = thumbRef.current;
    if (!state || !thumb) return;
    const transform = `translate3d(${state.x.value.toFixed(2)}px, 0, 0)`;
    const width = `${Math.max(0, state.width.value).toFixed(2)}px`;
    if (writtenRef.current.transform !== transform) {
      thumb.style.transform = transform;
      writtenRef.current.transform = transform;
    }
    if (writtenRef.current.width !== width) {
      thumb.style.width = width;
      writtenRef.current.width = width;
    }
  }, []);

  const stopLoop = useCallback(() => {
    const state = getState();
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    state.lastTime = 0;
  }, [getState]);

  const startLoop = useCallback(() => {
    const state = getState();
    if (state.rafId !== null) return;
    const tick = (now: number) => {
      const dt = state.lastTime > 0 ? (now - state.lastTime) / 1000 : 1 / 60;
      state.lastTime = now;
      advanceSpring(state.x, dt);
      advanceSpring(state.width, dt);
      applyThumb();
      if (isSpringSettled(state.x, 0.02) && isSpringSettled(state.width, 0.02)) {
        snapSpring(state.x);
        snapSpring(state.width);
        applyThumb();
        state.rafId = null;
        state.lastTime = 0;
        return;
      }
      state.rafId = requestAnimationFrame(tick);
    };
    state.rafId = requestAnimationFrame(tick);
  }, [applyThumb, getState]);

  const syncThumb = useCallback(
    (forceSnap: boolean) => {
      const state = getState();
      const index = options.findIndex((option) => option.value === value);
      if (index < 0) {
        stopLoop();
        snapSpring(state.x, 0);
        snapSpring(state.width, 0);
        applyThumb();
        return;
      }
      const button = buttonRefs.current[index];
      if (!button) return;
      const targetX = button.offsetLeft;
      const targetWidth = button.offsetWidth;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (forceSnap || reducedMotion || !state.initialized) {
        stopLoop();
        snapSpring(state.x, targetX);
        snapSpring(state.width, targetWidth);
        state.initialized = true;
        applyThumb();
        return;
      }

      const unchanged = Math.abs(state.x.target - targetX) < 0.25 && Math.abs(state.width.target - targetWidth) < 0.25;
      if (unchanged && isSpringSettled(state.x, 0.02) && isSpringSettled(state.width, 0.02)) return;
      setSpringTarget(state.x, targetX);
      setSpringTarget(state.width, targetWidth);
      startLoop();
    },
    [applyThumb, getState, options, startLoop, stopLoop, value],
  );

  useLayoutEffect(() => {
    syncThumb(false);
  }, [syncThumb]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => syncThumb(false));
    observer.observe(track);
    for (const button of buttonRefs.current) {
      if (button) observer.observe(button);
    }
    return () => observer.disconnect();
  }, [options.length, syncThumb]);

  useEffect(() => stopLoop, [stopLoop]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
    if (!options.length) return;
    event.preventDefault();
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % options.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + options.length) % options.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = options.length - 1;
    onChange(options[next].value);
    buttonRefs.current[next]?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={trackRef}
      role="group"
      aria-label={label}
      className={cn("relative flex items-center rounded-group bg-fg/[0.06] p-1", className)}
    >
      <span
        ref={thumbRef}
        aria-hidden="true"
        style={{ width: 0 }}
        className="pointer-events-none absolute top-1 left-0 h-8 rounded-control bg-elevated shadow-[0_2px_8px_rgba(0,0,0,0.1)]"
      />
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              buttonRefs.current[index] = node;
            }}
            type="button"
            aria-pressed={active}
            title={option.label}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "relative z-10 flex h-8 min-w-0 flex-1 items-center justify-center gap-2 rounded-control px-3 text-xs font-medium whitespace-nowrap transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
              active ? "font-semibold text-fg" : "text-fg-secondary hover:text-fg",
            )}
          >
            {option.icon && <Icon icon={option.icon} className="h-4 w-4" />}
            {option.leading}
            <span className="truncate">{option.label}</span>
            {option.badge}
          </button>
        );
      })}
    </div>
  );
}
