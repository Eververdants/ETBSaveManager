import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { CircleCheck, CircleX, Info, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { useNotificationStore, type ToastItem, type ToastTone } from "@/services/notificationService";
import { useI18n } from "@/i18n/loader";
import { useAppStore } from "@/stores/appStore";
import { TITLEBAR_HEIGHT } from "@/components/layout/chromeLayout";
import { MOTION_SPRING } from "@/utils/motion";
import {
  advanceSpring,
  createSpring,
  isSpringSettled,
  setSpringTarget,
  snapSpring,
  type SpringValue,
} from "@/utils/springMotion";
import { layoutToastStack, shouldDismissSwipe } from "@/utils/toastLayout";
import { cn } from "@/lib/utils";
import Icon from "./Icon";

const DEFAULT_DURATION = 3500;

const TONE_CLASS: Record<ToastTone, { badge: string; bar: string }> = {
  success: { badge: "bg-ok-soft text-ok", bar: "bg-ok/75" },
  error: { badge: "bg-danger-soft text-danger", bar: "bg-danger/75" },
  warning: { badge: "bg-warn-soft text-warn", bar: "bg-warn/75" },
  info: { badge: "bg-info-soft text-info", bar: "bg-info/75" },
};

const TONE_ICON: Record<ToastTone, LucideIcon> = {
  success: CircleCheck,
  error: CircleX,
  warning: TriangleAlert,
  info: Info,
};

function reducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

interface StackRuntime {
  springs: Map<string, SpringValue>;
  positions: Map<string, number>;
  wrappers: Map<string, HTMLDivElement>;
  heights: Map<string, number>;
  rafId: number | null;
  lastTime: number;
}

function useToastStackMotion(items: readonly { id: string; closing: boolean }[]) {
  const [stageHeight, setStageHeight] = useState(0);
  const itemsRef = useRef(items);
  const observerRef = useRef<ResizeObserver | null>(null);
  const runtimeRef = useRef<StackRuntime | null>(null);

  const getRuntime = useCallback((): StackRuntime => {
    if (!runtimeRef.current) {
      runtimeRef.current = {
        springs: new Map(),
        positions: new Map(),
        wrappers: new Map(),
        heights: new Map(),
        rafId: null,
        lastTime: 0,
      };
    }
    return runtimeRef.current;
  }, []);

  const writePositions = useCallback(() => {
    const rt = getRuntime();
    for (const [id, spring] of rt.springs) {
      const node = rt.wrappers.get(id);
      if (!node) continue;
      const transform = `translate3d(0, ${spring.value.toFixed(2)}px, 0)`;
      if (node.style.transform !== transform) node.style.transform = transform;
    }
  }, [getRuntime]);

  const stopLoop = useCallback(() => {
    const rt = getRuntime();
    if (rt.rafId !== null) cancelAnimationFrame(rt.rafId);
    rt.rafId = null;
    rt.lastTime = 0;
  }, [getRuntime]);

  const startLoop = useCallback(() => {
    const rt = getRuntime();
    if (rt.rafId !== null) return;
    const tick = (now: number) => {
      const dt = rt.lastTime > 0 ? Math.min(0.05, Math.max(0, (now - rt.lastTime) / 1000)) : 1 / 60;
      rt.lastTime = now;
      let settled = true;
      for (const spring of rt.springs.values()) {
        advanceSpring(spring, dt);
        if (!isSpringSettled(spring, 0.08)) settled = false;
      }
      writePositions();
      if (settled) {
        for (const spring of rt.springs.values()) snapSpring(spring);
        writePositions();
        rt.rafId = null;
        rt.lastTime = 0;
        return;
      }
      rt.rafId = requestAnimationFrame(tick);
    };
    rt.rafId = requestAnimationFrame(tick);
  }, [getRuntime, writePositions]);

  const retarget = useCallback(() => {
    const rt = getRuntime();
    for (const [id, node] of rt.wrappers) {
      if (node.offsetHeight > 0) rt.heights.set(id, node.offsetHeight);
    }
    const layout = layoutToastStack(itemsRef.current, rt.heights, rt.positions);
    for (const id of [...rt.springs.keys()]) {
      if (!layout.positions.has(id)) rt.springs.delete(id);
    }
    for (const [id, targetY] of layout.positions) {
      const spring = rt.springs.get(id);
      if (spring) setSpringTarget(spring, targetY);
      else rt.springs.set(id, createSpring(targetY, MOTION_SPRING.toastStack));
    }
    rt.positions = layout.positions;
    setStageHeight((prev) => (prev === layout.height ? prev : layout.height));
    writePositions();
    if (!reducedMotion()) startLoop();
  }, [getRuntime, startLoop, writePositions]);

  useLayoutEffect(() => {
    itemsRef.current = items;
    retarget();
  }, [items, retarget]);

  const registerWrapper = useCallback(
    (id: string, node: HTMLDivElement | null) => {
      const rt = getRuntime();
      const prev = rt.wrappers.get(id);
      if (prev) observerRef.current?.unobserve(prev);
      if (node) {
        rt.wrappers.set(id, node);
        observerRef.current?.observe(node);
        if (node.offsetHeight > 0) rt.heights.set(id, node.offsetHeight);
      } else {
        rt.wrappers.delete(id);
        rt.heights.delete(id);
      }
    },
    [getRuntime],
  );

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => retarget());
    observerRef.current = observer;
    for (const node of getRuntime().wrappers.values()) observer.observe(node);
    return () => {
      observer.disconnect();
      observerRef.current = null;
    };
  }, [getRuntime, retarget]);

  useEffect(() => stopLoop, [stopLoop]);

  return { stageHeight, registerWrapper };
}

interface ToastCardRuntime {
  presence: SpringValue;
  drag: SpringValue;
  rafId: number | null;
  lastTime: number;
  duration: number;
  remainingMs: number;
  timerKey: number;
  paused: boolean;
  closing: boolean;
  writtenOpacity: string;
  writtenTransform: string;
  writtenProgress: string;
}

interface SwipeState {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  deltaX: number;
  velocity: number;
  axis: boolean;
  active: boolean;
}

function ToastCard({ item }: { item: ToastItem }) {
  const remove = useNotificationStore((s) => s.remove);
  const finalizeRemove = useNotificationStore((s) => s.finalizeRemove);
  const { t } = useI18n();
  const duration = item.duration ?? DEFAULT_DURATION;

  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const paused = hovered || focused || dragging;

  const cardRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<SwipeState | null>(null);
  const runtimeRef = useRef<ToastCardRuntime | null>(null);

  const getRuntime = useCallback((): ToastCardRuntime => {
    if (!runtimeRef.current) {
      runtimeRef.current = {
        presence: createSpring(0, MOTION_SPRING.toast),
        drag: createSpring(0, MOTION_SPRING.toastDrag),
        rafId: null,
        lastTime: 0,
        duration: 0,
        remainingMs: 0,
        timerKey: 0,
        paused: false,
        closing: true,
        writtenOpacity: "",
        writtenTransform: "",
        writtenProgress: "",
      };
    }
    return runtimeRef.current;
  }, []);

  const applyVisuals = useCallback(() => {
    const rt = getRuntime();
    const card = cardRef.current;
    if (!card) return;
    const p = rt.presence.value;
    const opacity = Math.max(0, Math.min(1, p)).toFixed(3);
    const direction = rt.drag.target < -1 ? -1 : 1;
    const x = rt.drag.value + (1 - p) * 32 * direction;
    const scale = 0.96 + 0.04 * p;
    const transform = `translate3d(${x.toFixed(2)}px, 0, 0) scale(${scale.toFixed(4)})`;
    if (rt.writtenOpacity !== opacity) {
      card.style.opacity = opacity;
      rt.writtenOpacity = opacity;
    }
    if (rt.writtenTransform !== transform) {
      card.style.transform = transform;
      rt.writtenTransform = transform;
    }
  }, [getRuntime]);

  const applyProgress = useCallback(() => {
    const rt = getRuntime();
    const bar = progressRef.current;
    if (!bar || rt.duration <= 0) return;
    const ratio = Math.max(0, Math.min(1, rt.remainingMs / rt.duration));
    const transform = `scaleX(${ratio.toFixed(4)})`;
    if (rt.writtenProgress !== transform) {
      bar.style.transform = transform;
      rt.writtenProgress = transform;
    }
  }, [getRuntime]);

  const stopLoop = useCallback(() => {
    const rt = getRuntime();
    if (rt.rafId !== null) cancelAnimationFrame(rt.rafId);
    rt.rafId = null;
    rt.lastTime = 0;
  }, [getRuntime]);

  const startLoop = useCallback(() => {
    const rt = getRuntime();
    applyVisuals();
    applyProgress();
    if (rt.rafId !== null) return;

    const tick = (now: number) => {
      const dtMs = rt.lastTime > 0 ? Math.max(0, now - rt.lastTime) : 16;
      const dtSec = Math.min(0.05, dtMs / 1000);
      rt.lastTime = now;
      setSpringTarget(rt.presence, rt.closing ? 0 : 1);

      if (reducedMotion()) {
        snapSpring(rt.presence);
        snapSpring(rt.drag);
      } else {
        advanceSpring(rt.presence, dtSec);
        advanceSpring(rt.drag, dtSec);
      }
      applyVisuals();

      if (!rt.paused && !rt.closing && rt.duration > 0) {
        rt.remainingMs = Math.max(0, rt.remainingMs - dtMs);
        applyProgress();
        if (rt.remainingMs <= 0) {
          rt.closing = true;
          setSpringTarget(rt.presence, 0);
          remove(item.id);
        }
      }

      const settled =
        Math.abs(rt.presence.value - rt.presence.target) <= 0.004 &&
        Math.abs(rt.presence.velocity) <= 0.04 &&
        isSpringSettled(rt.drag, 0.05);
      if (rt.closing && (settled || reducedMotion())) {
        snapSpring(rt.presence, 0);
        snapSpring(rt.drag, rt.drag.value);
        applyVisuals();
        rt.rafId = null;
        rt.lastTime = 0;
        finalizeRemove(item.id);
        return;
      }

      if (settled && (rt.paused || rt.duration <= 0)) {
        snapSpring(rt.presence);
        snapSpring(rt.drag);
        applyVisuals();
        rt.rafId = null;
        rt.lastTime = 0;
        return;
      }
      rt.rafId = requestAnimationFrame(tick);
    };

    rt.rafId = requestAnimationFrame(tick);
  }, [applyProgress, applyVisuals, finalizeRemove, getRuntime, item.id, remove]);

  useLayoutEffect(() => {
    const rt = getRuntime();
    if (rt.timerKey !== item.createdAt || rt.duration !== duration) {
      rt.timerKey = item.createdAt;
      rt.duration = Math.max(0, duration);
      rt.remainingMs = rt.duration;
      rt.writtenProgress = "";
    }
    rt.closing = item.closing;
    rt.paused = paused || rt.duration <= 0;
    setSpringTarget(rt.presence, rt.closing ? 0 : 1);
    startLoop();
  }, [duration, getRuntime, item.closing, item.createdAt, paused, startLoop]);

  useEffect(() => stopLoop, [stopLoop]);

  const requestClose = useCallback(() => {
    const rt = getRuntime();
    rt.closing = true;
    setSpringTarget(rt.presence, 0);
    remove(item.id);
    startLoop();
  }, [getRuntime, item.id, remove, startLoop]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    swipeRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: e.timeStamp || performance.now(),
      deltaX: 0,
      velocity: 0,
      axis: false,
      active: true,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const swipe = swipeRef.current;
    if (!swipe?.active || swipe.pointerId !== e.pointerId) return;
    const dx = e.clientX - swipe.startX;
    const dy = e.clientY - swipe.startY;
    if (!swipe.axis) {
      if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy)) return;
      swipe.axis = true;
      setDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Pointer capture is best-effort in synthetic environments.
      }
    }
    const now = e.timeStamp || performance.now();
    const dt = Math.max(1, now - swipe.lastTime);
    swipe.velocity = swipe.velocity * 0.4 + ((e.clientX - swipe.lastX) / dt) * 0.6;
    swipe.lastX = e.clientX;
    swipe.lastTime = now;
    swipe.deltaX = dx;
    const rt = getRuntime();
    setSpringTarget(rt.drag, dx);
    startLoop();
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const swipe = swipeRef.current;
    if (!swipe?.active || swipe.pointerId !== e.pointerId) return;
    swipe.active = false;
    if (swipe.axis) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore uncaptured synthetic pointers.
      }
      setDragging(false);
      const rt = getRuntime();
      if (shouldDismissSwipe(swipe.deltaX, swipe.velocity)) {
        requestClose();
        return;
      }
      setSpringTarget(rt.drag, 0);
      startLoop();
    } else {
      setDragging(false);
    }
    swipeRef.current = null;
  };

  const tone: ToastTone =
    item.type === "success" || item.type === "error" || item.type === "warning" ? item.type : "info";
  const icon = item.icon ?? TONE_ICON[tone];
  const hasActions = Boolean(item.actions?.length);

  return (
    <div
      ref={cardRef}
      data-toast-card="true"
      role={tone === "error" ? "alert" : "status"}
      aria-atomic="true"
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className={cn(
        "toast-surface group relative w-full cursor-default overflow-hidden rounded-sheet p-4 text-fg select-none [touch-action:pan-y]",
        item.closing ? "pointer-events-none" : "pointer-events-auto",
      )}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-control", TONE_CLASS[tone].badge)}
        >
          <Icon icon={icon} className="h-4 w-4" strokeWidth={1.9} />
        </span>

        <div className="flex min-h-8 min-w-0 flex-1 items-center">
          <p className="break-words text-[13px] leading-5 font-medium text-fg">{item.message}</p>
        </div>

        {item.count > 1 && (
          <span
            aria-hidden="true"
            className="flex h-5 min-w-6 shrink-0 self-center items-center justify-center rounded-pill bg-primary/10 px-1 text-[11px] leading-4 font-semibold text-primary"
          >
            ×{item.count}
          </span>
        )}

        <button
          type="button"
          onClick={requestClose}
          aria-label={t("common.close")}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-tertiary opacity-0 transition-[opacity,background-color,color] duration-150 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 hover:bg-fg/[0.07] hover:text-fg"
        >
          <Icon icon={X} className="h-4 w-4" />
        </button>
      </div>

      {hasActions && (
        <div className="mt-3 flex flex-wrap gap-2 pl-11">
          {item.actions!.map((action, index) => (
            <button
              key={`${action.text}-${index}`}
              type="button"
              onClick={() => {
                try {
                  action.onClick(item.id);
                } finally {
                  requestClose();
                }
              }}
              className="inline-flex h-8 items-center justify-center rounded-control bg-primary/10 px-3 text-xs font-medium text-primary transition-[background-color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary/15 active:scale-[0.97]"
            >
              {action.text}
            </button>
          ))}
        </div>
      )}

      {duration > 0 && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-fg/[0.05]">
          <div
            ref={progressRef}
            style={{ transform: "scaleX(1)" }}
            className={cn("h-full w-full origin-left", TONE_CLASS[tone].bar)}
          />
        </div>
      )}
    </div>
  );
}

interface ToastSlotProps {
  item: ToastItem;
  zIndex: number;
  registerWrapper: (id: string, node: HTMLDivElement | null) => void;
}

const ToastSlot = memo(function ToastSlot({ item, zIndex, registerWrapper }: ToastSlotProps) {
  const ref = useCallback((node: HTMLDivElement | null) => registerWrapper(item.id, node), [item.id, registerWrapper]);
  return (
    <div
      ref={ref}
      data-toast-slot={item.id}
      data-closing={item.closing ? "true" : "false"}
      inert={item.closing}
      className="pointer-events-none absolute top-0 left-0 w-full"
      style={{ zIndex }}
    >
      <ToastCard item={item} />
    </div>
  );
});

export default function NotificationPopup() {
  const items = useNotificationStore((s) => s.items);
  const titleBarVisible = useAppStore((s) => s.titleBarVisible);
  const visualItems = useMemo(() => [...items].reverse(), [items]);
  const { stageHeight, registerWrapper } = useToastStackMotion(visualItems);

  if (items.length === 0) return null;

  return createPortal(
    <div
      data-toast-stack="true"
      className="pointer-events-none fixed right-6 z-[500] w-[352px]"
      style={{ top: titleBarVisible ? TITLEBAR_HEIGHT + 12 : 12 }}
    >
      <div className="relative w-full" style={{ height: stageHeight }}>
        {visualItems.map((item, index) => (
          <ToastSlot key={item.id} item={item} zIndex={visualItems.length - index} registerWrapper={registerWrapper} />
        ))}
      </div>
    </div>,
    document.body,
  );
}
