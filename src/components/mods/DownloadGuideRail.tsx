import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { FolderDown, FolderOpen, MousePointerClick, ShieldCheck, type LucideIcon } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/utils/ui/format";
import { MOTION_SPRING } from "@/utils/ui/motion";
import {
  advanceSpring,
  createSpring,
  isSpringSettled,
  setSpringTarget,
  snapSpring,
  type SpringValue,
} from "@/utils/ui/spring";
import { resolveGuideActiveIndex, resolveGuideTones, type GuideTone } from "@/utils/nexus/ui";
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
  done: "bg-ok-soft",
  active: "bg-fg/[0.08] text-fg",
  pending: "bg-surface-2 text-fg-tertiary",
  error: "bg-danger-soft text-danger",
};

// Pastel status tokens in some themes need mixing toward text-primary to stay legible.
const OK_FG = "color-mix(in srgb, var(--color-success) 36%, var(--text-primary) 64%)";
const WARN_FG = "color-mix(in srgb, var(--color-warning) 30%, var(--text-primary) 70%)";
const ELEVATED_BG = "color-mix(in srgb, var(--bg-elevated) 88%, white)";

function shortPath(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).slice(-2).join("\\");
}

/**
 * Compact three-step capsule above the embedded page. The active surface glides
 * on damped springs so rapid login/download changes retarget without jumping.
 */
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
  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const stateRef = useRef<{
    x: SpringValue;
    width: SpringValue;
    rafId: number | null;
    lastTime: number;
    initialized: boolean;
  } | null>(null);
  const writtenRef = useRef({ transform: "", width: "" });

  const getState = useCallback(() => {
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
      const item = itemRefs.current[activeIndex];
      if (!item) return;
      const targetX = item.offsetLeft;
      const targetWidth = item.offsetWidth;
      const state = getState();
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
    [activeIndex, applyThumb, getState, startLoop, stopLoop],
  );

  useLayoutEffect(() => {
    syncThumb(false);
  }, [syncThumb]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => syncThumb(false));
    observer.observe(track);
    for (const item of itemRefs.current) {
      if (item) observer.observe(item);
    }
    return () => observer.disconnect();
  }, [syncThumb]);

  useEffect(() => stopLoop, [stopLoop]);

  const loginLabel =
    loggedIn === true
      ? t("mods.nexus.download.stepLoginDone")
      : loggedIn === false
        ? t("mods.nexus.download.stepLoginTodo")
        : t("mods.nexus.download.stepLoginChecking");
  const savePath = shortPath(downloadDir) || t("mods.nexus.download.saveLocationFallback");

  const segmentClass =
    "relative z-10 flex h-10 min-w-0 flex-1 items-center gap-2 rounded-control px-3 text-left transition-colors duration-150";

  return (
    <nav
      aria-label={t("mods.nexus.download.title")}
      data-active-index={activeIndex}
      data-guide-capsule=""
      className={cn("shrink-0 rounded-surface bg-surface p-2 shadow-card", className)}
    >
      <div ref={trackRef} className="relative flex items-center gap-1">
        <span
          ref={thumbRef}
          aria-hidden="true"
          style={{ width: 0, transform: "translate3d(0, 0, 0)", backgroundColor: ELEVATED_BG }}
          className="pointer-events-none absolute top-0 left-0 h-10 rounded-control shadow-card"
        />

        <div
          ref={(node) => {
            itemRefs.current[0] = node;
          }}
          data-tone={tones[0]}
          data-active={activeIndex === 0 ? "true" : "false"}
          title={loggedIn === false ? t("mods.nexus.download.stepLoginHint") : undefined}
          className={segmentClass}
        >
          <FlowIcon icon={ShieldCheck} tone={tones[0]} />
          <span className="truncate text-xs font-medium text-fg">{t("mods.nexus.download.stepLoginTitle")}</span>
          <span
            style={
              loggedIn === true
                ? { color: OK_FG, backgroundColor: "var(--color-success-bg)" }
                : loggedIn === false
                  ? { color: WARN_FG, backgroundColor: "var(--color-warning-bg)" }
                  : undefined
            }
            className={cn(
              "ml-auto shrink-0 rounded-pill px-2 py-1 text-[11px] leading-3 font-medium transition-colors duration-200",
              loggedIn === null && "bg-fg/[0.06] text-fg-tertiary",
            )}
          >
            {loginLabel}
          </span>
        </div>

        <div
          ref={(node) => {
            itemRefs.current[1] = node;
          }}
          data-tone={tones[1]}
          data-active={activeIndex === 1 ? "true" : "false"}
          className={segmentClass}
        >
          <FlowIcon icon={MousePointerClick} tone={tones[1]} />
          <span className="truncate text-xs font-medium text-fg">{t("mods.nexus.download.stepSlowTitle")}</span>
          <span
            aria-hidden={tones[1] !== "active"}
            className={cn(
              "ml-auto shrink-0 rounded-pill bg-fg/[0.06] px-2 py-1 text-[11px] leading-3 font-medium text-fg transition-opacity duration-200",
              tones[1] === "active" ? "opacity-100" : "opacity-0",
            )}
          >
            {t("mods.nexus.download.stepManualHint")}
          </span>
        </div>

        <button
          ref={(node) => {
            itemRefs.current[2] = node;
          }}
          type="button"
          data-tone={tones[2]}
          data-active={activeIndex === 2 ? "true" : "false"}
          onClick={onOpenFolder}
          aria-label={t("mods.nexus.download.openFolder")}
          title={downloadDir || t("mods.nexus.download.openFolder")}
          className={cn(
            segmentClass,
            "group cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
          )}
        >
          <FlowIcon icon={FolderDown} tone={tones[2]} />
          <span className="shrink-0 text-xs font-medium text-fg">{t("mods.nexus.download.stepSaveTitle")}</span>
          <span className="ml-auto flex min-w-0 items-center gap-1 text-fg-tertiary transition-colors duration-200 group-hover:text-fg">
            <span className="truncate text-xs">{savePath}</span>
            <Icon icon={FolderOpen} className="h-3.5 w-3.5 shrink-0" />
          </span>
        </button>
      </div>
    </nav>
  );
}

function FlowIcon({ icon, tone }: { icon: LucideIcon; tone: GuideTone }) {
  return (
    <span
      style={tone === "done" ? { color: OK_FG } : undefined}
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-control transition-colors duration-200",
        ICON_TONE[tone],
      )}
    >
      <Icon icon={icon} className="h-4 w-4" />
    </span>
  );
}
