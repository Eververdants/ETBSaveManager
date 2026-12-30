import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { ArrowUpRight, FolderDown, MousePointerClick, ShieldCheck, type LucideIcon } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/lib/utils";
import { MOTION_SPRING } from "@/utils/motion";
import {
  advanceSpring,
  createSpring,
  isSpringSettled,
  setSpringTarget,
  snapSpring,
  type SpringValue,
} from "@/utils/springMotion";
import { resolveGuideActiveIndex, resolveGuideTones, type GuideTone } from "@/utils/downloadGuide";
import Icon from "@/components/ui/Icon";

interface DownloadGuideRailProps {
  loggedIn: boolean | null;
  started: boolean;
  downloading: boolean;
  completed: boolean;
  failed: boolean;
  downloadDir: string;
  onOpenFolder: () => void;
  className?: string;
}

const ICON_TONE: Record<GuideTone, string> = {
  done: "bg-ok-soft text-ok",
  active: "bg-primary text-white shadow-card",
  pending: "bg-fg/[0.06] text-fg-tertiary",
  error: "bg-danger-soft text-danger",
};

function shortPath(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).slice(-2).join("\\") || "";
}

export default function DownloadGuideRail({
  loggedIn,
  started,
  downloading,
  completed,
  failed,
  downloadDir,
  onOpenFolder,
  className,
}: DownloadGuideRailProps) {
  const { t } = useI18n();
  const tones = resolveGuideTones({ loginDone: loggedIn === true, started, downloading, completed, failed });
  const activeIndex = resolveGuideActiveIndex(tones);

  const trackRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Array<HTMLElement | null>>([]);
  const thumbRef = useRef<HTMLDivElement>(null);
  const springStateRef = useRef<{
    y: SpringValue;
    height: SpringValue;
    rafId: number | null;
    lastTime: number;
    initialized: boolean;
  } | null>(null);
  const writtenRef = useRef({ transform: "", height: "" });

  const getSpringState = useCallback(() => {
    if (!springStateRef.current) {
      springStateRef.current = {
        y: createSpring(0, MOTION_SPRING.calm),
        height: createSpring(0, MOTION_SPRING.calm),
        rafId: null,
        lastTime: 0,
        initialized: false,
      };
    }
    return springStateRef.current;
  }, []);

  const applyThumb = useCallback(() => {
    const state = springStateRef.current;
    const thumb = thumbRef.current;
    if (!state || !thumb) return;
    const transform = `translate3d(0, ${state.y.value.toFixed(2)}px, 0)`;
    const height = `${Math.max(0, state.height.value).toFixed(2)}px`;
    if (writtenRef.current.transform !== transform) {
      thumb.style.transform = transform;
      writtenRef.current.transform = transform;
    }
    if (writtenRef.current.height !== height) {
      thumb.style.height = height;
      writtenRef.current.height = height;
    }
  }, []);

  const stopLoop = useCallback(() => {
    const state = getSpringState();
    if (state.rafId !== null) cancelAnimationFrame(state.rafId);
    state.rafId = null;
    state.lastTime = 0;
  }, [getSpringState]);

  const startLoop = useCallback(() => {
    const state = getSpringState();
    if (state.rafId !== null) return;
    const tick = (now: number) => {
      const dt = state.lastTime > 0 ? (now - state.lastTime) / 1000 : 1 / 60;
      state.lastTime = now;
      advanceSpring(state.y, dt);
      advanceSpring(state.height, dt);
      applyThumb();
      if (isSpringSettled(state.y, 0.02) && isSpringSettled(state.height, 0.02)) {
        snapSpring(state.y);
        snapSpring(state.height);
        applyThumb();
        state.rafId = null;
        state.lastTime = 0;
        return;
      }
      state.rafId = requestAnimationFrame(tick);
    };
    state.rafId = requestAnimationFrame(tick);
  }, [applyThumb, getSpringState]);

  const syncThumb = useCallback(
    (forceSnap = false) => {
      const row = rowRefs.current[activeIndex];
      if (!row) return;
      const state = getSpringState();
      const targetY = row.offsetTop;
      const targetHeight = row.offsetHeight;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (forceSnap || reducedMotion || !state.initialized) {
        stopLoop();
        snapSpring(state.y, targetY);
        snapSpring(state.height, targetHeight);
        state.initialized = true;
        applyThumb();
        return;
      }
      const unchanged =
        Math.abs(state.y.target - targetY) < 0.25 && Math.abs(state.height.target - targetHeight) < 0.25;
      if (unchanged && isSpringSettled(state.y, 0.02) && isSpringSettled(state.height, 0.02)) return;
      setSpringTarget(state.y, targetY);
      setSpringTarget(state.height, targetHeight);
      startLoop();
    },
    [activeIndex, applyThumb, getSpringState, startLoop, stopLoop],
  );

  useLayoutEffect(() => {
    syncThumb(false);
  }, [syncThumb]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => syncThumb(false));
    observer.observe(track);
    for (const row of rowRefs.current) {
      if (row) observer.observe(row);
    }
    return () => observer.disconnect();
  }, [syncThumb]);

  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animations: Animation[] = [];
    rowRefs.current.forEach((row, index) => {
      if (!row || typeof row.animate !== "function") return;
      animations.push(
        row.animate(
          [
            { opacity: 0, transform: "translate3d(0, 8px, 0)" },
            { opacity: 1, transform: "translate3d(0, 0, 0)" },
          ],
          {
            duration: 320,
            delay: index * 40,
            easing: "cubic-bezier(0.22, 1.2, 0.36, 1)",
            fill: "backwards",
          },
        ),
      );
    });
    return () => animations.forEach((animation) => animation.cancel());
  }, []);

  useEffect(() => stopLoop, [stopLoop]);

  const loginSubtitle =
    loggedIn === true
      ? t("mods.nexus.download.stepLoginDone")
      : loggedIn === false
        ? `${t("mods.nexus.download.stepLoginTodo")} · ${t("mods.nexus.download.stepLoginHint")}`
        : t("mods.nexus.download.stepLoginChecking");

  const saveTarget = shortPath(downloadDir) || t("mods.nexus.download.saveLocationFallback");

  return (
    <section
      aria-label={t("mods.nexus.download.title")}
      data-active-index={activeIndex}
      className={cn("rounded-surface bg-surface p-2 shadow-card", className)}
    >
      <div ref={trackRef} className="relative flex flex-col gap-1">
        <div
          ref={thumbRef}
          aria-hidden="true"
          style={{ height: 0, transform: "translate3d(0, 0, 0)" }}
          className="pointer-events-none absolute top-0 left-0 w-full overflow-hidden rounded-control bg-elevated shadow-card"
        >
          <span
            className={cn(
              "absolute top-3 bottom-3 left-0 w-1 rounded-pill transition-colors duration-200",
              completed ? "bg-ok" : failed ? "bg-danger" : "bg-primary",
            )}
          />
        </div>

        <StepRow
          refCallback={(node) => {
            rowRefs.current[0] = node;
          }}
          active={activeIndex === 0}
          tone={tones[0]}
          icon={ShieldCheck}
          title={t("mods.nexus.download.stepLoginTitle")}
          subtitle={loginSubtitle}
          subtitleClass={loggedIn === true ? "text-ok" : loggedIn === false ? "text-warn" : "text-fg-tertiary"}
        />

        <StepRow
          refCallback={(node) => {
            rowRefs.current[1] = node;
          }}
          active={activeIndex === 1}
          tone={tones[1]}
          icon={MousePointerClick}
          title={t("mods.nexus.download.stepSlowTitle")}
          subtitle={t("mods.nexus.download.stepManualHint")}
          subtitleClass={tones[1] === "active" ? "text-primary" : "text-fg-tertiary"}
        />

        <StepRow
          refCallback={(node) => {
            rowRefs.current[2] = node;
          }}
          active={activeIndex === 2}
          tone={tones[2]}
          icon={FolderDown}
          title={t("mods.nexus.download.stepSaveTitle")}
          subtitle={saveTarget}
          subtitleClass="text-fg-tertiary"
          actionLabel={t("mods.nexus.download.openFolder")}
          actionTitle={downloadDir || undefined}
          onClick={onOpenFolder}
        />
      </div>
    </section>
  );
}

function StepRow({
  refCallback,
  active,
  tone,
  icon,
  title,
  subtitle,
  subtitleClass,
  actionLabel,
  actionTitle,
  onClick,
}: {
  refCallback: (node: HTMLElement | null) => void;
  active: boolean;
  tone: GuideTone;
  icon: LucideIcon;
  title: string;
  subtitle: string;
  subtitleClass: string;
  actionLabel?: string;
  actionTitle?: string;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <SpringGlyph icon={icon} tone={tone} pulseKey={`${tone}-${active ? 1 : 0}`} />
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block truncate text-sm leading-5 font-medium",
            tone === "pending" ? "text-fg-secondary" : "text-fg",
          )}
        >
          {title}
        </span>
        <span className={cn("mt-1 block truncate text-xs leading-4", subtitleClass)} title={subtitle}>
          {subtitle}
        </span>
      </span>
      {onClick ? (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-tertiary transition-colors duration-200 group-hover:bg-primary/10 group-hover:text-primary">
          <Icon icon={ArrowUpRight} className="h-4 w-4" />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            "mr-1 h-2 w-2 shrink-0 rounded-pill transition-colors duration-200",
            tone === "done" ? "bg-ok" : tone === "active" ? "bg-primary" : tone === "error" ? "bg-danger" : "bg-fg/20",
          )}
        />
      )}
    </>
  );

  const classes = cn(
    "group relative z-10 flex h-16 w-full items-center gap-3 rounded-control px-3 text-left outline-none transition-colors duration-200",
    onClick && "cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
  );

  if (onClick) {
    return (
      <button
        ref={refCallback}
        type="button"
        data-tone={tone}
        data-active={active ? "true" : "false"}
        onClick={onClick}
        aria-label={actionLabel}
        title={actionTitle ?? subtitle}
        className={classes}
      >
        {inner}
      </button>
    );
  }

  return (
    <div ref={refCallback} data-tone={tone} data-active={active ? "true" : "false"} className={classes}>
      {inner}
    </div>
  );
}

function SpringGlyph({ icon, tone, pulseKey }: { icon: LucideIcon; tone: GuideTone; pulseKey: string }) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const springRef = useRef<SpringValue | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const spring = springRef.current ?? createSpring(1, MOTION_SPRING.press);
    springRef.current = spring;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      snapSpring(spring, 1);
      if (boxRef.current) boxRef.current.style.transform = "none";
      return;
    }
    setSpringTarget(spring, 1.14);
    spring.value = Math.min(spring.value, 0.94);
    let lastTime = 0;
    const tick = (now: number) => {
      const dt = lastTime > 0 ? (now - lastTime) / 1000 : 1 / 60;
      lastTime = now;
      advanceSpring(spring, dt);
      if (boxRef.current) {
        boxRef.current.style.transform = `scale(${spring.value.toFixed(4)})`;
      }
      if (isSpringSettled(spring)) {
        snapSpring(spring, 1);
        if (boxRef.current) boxRef.current.style.transform = "scale(1)";
        rafRef.current = null;
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [pulseKey]);

  return (
    <span
      ref={boxRef}
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-control transition-colors duration-200",
        ICON_TONE[tone],
      )}
    >
      <Icon icon={icon} className="h-5 w-5" />
    </span>
  );
}
