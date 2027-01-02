import { useCallback, useEffect, useRef, type ReactNode } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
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

interface SpringPressButtonProps {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  type?: "button" | "submit";
  onClick?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}

/** Icon/action button driven by interruptible hover and press springs. */
export default function SpringPressButton({
  children,
  className,
  disabled = false,
  title,
  ariaLabel,
  type = "button",
  onClick,
}: SpringPressButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const stateRef = useRef<{
    hover: SpringValue;
    press: SpringValue;
    rafId: number | null;
    lastTime: number;
  } | null>(null);

  const getState = useCallback(() => {
    if (!stateRef.current) {
      stateRef.current = {
        hover: createSpring(0, MOTION_SPRING.spatial),
        press: createSpring(0, MOTION_SPRING.press),
        rafId: null,
        lastTime: 0,
      };
    }
    return stateRef.current;
  }, []);

  const applyFrame = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    const state = getState();
    const scale = 1 + 0.045 * state.hover.value - 0.075 * state.press.value;
    const lift = -1.5 * state.hover.value + 0.5 * state.press.value;
    button.style.transform = `translate3d(0, ${lift.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    button.style.willChange = "transform";
  }, [getState]);

  const stopLoop = useCallback(() => {
    const state = getState();
    if (state.rafId !== null) cancelAnimationFrame(state.rafId);
    state.rafId = null;
    state.lastTime = 0;
  }, [getState]);

  const startLoop = useCallback(() => {
    const state = getState();
    if (state.rafId !== null) return;
    const tick = (now: number) => {
      const dt = state.lastTime > 0 ? (now - state.lastTime) / 1000 : 1 / 60;
      state.lastTime = now;
      advanceSpring(state.hover, dt);
      advanceSpring(state.press, dt);
      applyFrame();
      if (isSpringSettled(state.hover) && isSpringSettled(state.press)) {
        snapSpring(state.hover);
        snapSpring(state.press);
        applyFrame();
        buttonRef.current?.style.setProperty("will-change", "auto");
        state.rafId = null;
        state.lastTime = 0;
        return;
      }
      state.rafId = requestAnimationFrame(tick);
    };
    state.rafId = requestAnimationFrame(tick);
  }, [applyFrame, getState]);

  const retarget = useCallback(
    (hover: number, press: number) => {
      if (disabled) return;
      const state = getState();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        stopLoop();
        snapSpring(state.hover, hover);
        snapSpring(state.press, press);
        applyFrame();
        return;
      }
      setSpringTarget(state.hover, hover);
      setSpringTarget(state.press, press);
      startLoop();
    },
    [applyFrame, disabled, getState, startLoop, stopLoop],
  );

  useEffect(() => stopLoop, [stopLoop]);

  const onPointerEnter = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === "touch") return;
    retarget(1, 0);
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    retarget(1, 1);
  };
  const release = () => retarget(0, 0);

  return (
    <button
      ref={buttonRef}
      type={type}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      onClick={onClick}
      onPointerEnter={onPointerEnter}
      onPointerDown={onPointerDown}
      onPointerLeave={release}
      onPointerUp={release}
      onPointerCancel={release}
      className={cn(className, disabled && "pointer-events-none opacity-40")}
    >
      {children}
    </button>
  );
}
