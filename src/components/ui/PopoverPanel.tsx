import { cn } from "@/utils/ui/format";
import type { ReactNode } from "react";

/**
 * Anchored popover whose open/close motion is a plain CSS transition, so it can be
 * interrupted at any point.
 *
 * An earlier version drove the enter with a `mounted`/`shown` state machine plus
 * `requestAnimationFrame` and a `setTimeout` for the exit. That hands ownership of
 * the motion to timers: toggling twice in quick succession (open → close → open)
 * fights those gates, so the panel stalls, flashes, or restarts from zero instead of
 * continuing from where the eye last saw it.
 *
 * Here the element is always mounted and only its `opacity`/`translate`/`scale`
 * change. Toggling mid-flight just retargets the running transition and the
 * compositor interpolates from the current value — no timers, nothing to desync.
 * `inert` + `pointer-events-none` keep the closed panel out of the focus order and
 * out of hit testing.
 *
 * Only those three properties animate: no blur, no layout, nothing that would force
 * the 127-card grid underneath to repaint.
 */
export default function PopoverPanel({
  open,
  className,
  children,
  align = "right",
}: {
  open: boolean;
  className?: string;
  children: ReactNode;
  align?: "left" | "right";
}) {
  return (
    <div
      data-state={open ? "open" : "closed"}
      aria-hidden={!open}
      inert={!open}
      className={cn(
        "absolute top-full z-40 mt-2 origin-top",
        // Curve choice is about interruption, not taste: a transition retargets from
        // the current value but restarts its timing function, so a curve with a steep
        // start (e.g. cubic-bezier(0.32,0.72,0,1), slope ≈ 2.25) makes a reversed
        // panel jump most of the way in one frame. This standard curve starts and
        // ends with zero slope, so an interrupted panel glides out of where it is.
        "transition-[opacity,translate,scale] duration-150 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none",
        align === "right" ? "right-0" : "left-0",
        open ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none -translate-y-1 scale-[0.98] opacity-0",
        className,
      )}
    >
      {children}
    </div>
  );
}
