import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/lib/utils";
import { useArchiveStore } from "@/stores/archiveStore";
import type { ArchiveData } from "@/types";
import { getLevelImage } from "@/utils/levelUtils";
import { searchArchives, splitHighlightSegments, tokenizeSearchQuery } from "@/utils/archiveSearch";
import { createTween, easeInOutCubic, retargetTween, sampleTweensFrame } from "@/utils/motion";
import SidebarGlyph from "@/components/layout/SidebarGlyph";
import { SEARCH_LAYOUT, TITLEBAR_HEIGHT } from "@/components/layout/chromeLayout";

const CLOSED_HEIGHT = SEARCH_LAYOUT.closedHeight;
const ROW_HEIGHT = SEARCH_LAYOUT.rowHeight;
const ROW_SCREEN_TOP = (TITLEBAR_HEIGHT - ROW_HEIGHT) / 2;
const RESULTS_TOP = ROW_SCREEN_TOP + ROW_HEIGHT;
const FILTER_PANEL_HEIGHT = 160;
const CLOSED_TOP = (TITLEBAR_HEIGHT - CLOSED_HEIGHT) / 2;
const OPEN_TOP = ROW_SCREEN_TOP;
const CONTENT_INSET = SEARCH_LAYOUT.contentInset; // equal visual inset on all four sides of the capsule
const RESULT_ROW_HEIGHT = SEARCH_LAYOUT.resultRowHeight;
const RESULT_LIST_PADDING = SEARCH_LAYOUT.resultListPadding;
const RESULT_GAP = SEARCH_LAYOUT.resultGap;
const EMPTY_INNER_HEIGHT = SEARCH_LAYOUT.emptyInnerHeight;
const CLUSTER_WIDTH = SEARCH_LAYOUT.clusterWidth;
const OPEN_WIDTH_CSS = `min(${SEARCH_LAYOUT.maxWidth}px, calc(100vw - 32px))`;
const MAX_RESULTS = SEARCH_LAYOUT.maxResults;
const MORPH_OPEN_MS = 320;
const MORPH_CLOSE_MS = 200;

interface MorphController {
  setOpen: (open: boolean) => void;
  setTargetHeight: (height: number) => void;
  setFilterMode: (filterMode: boolean) => void;
  snapFilterMode: (filterMode: boolean) => void;
  dispose: () => void;
}

const DIFFICULTY_DOT: Record<string, string> = {
  easy: "bg-emerald-500",
  normal: "bg-sky-500",
  hard: "bg-amber-500",
  nightmare: "bg-rose-500",
};

const DIFFICULTY_OPTIONS = ["", "easy", "normal", "hard", "nightmare"] as const;
const VISIBILITY_OPTIONS = [
  { value: "", key: "archiveSearch.all" },
  { value: "visible", key: "archiveSearch.visible" },
  { value: "hidden", key: "archiveSearch.hidden" },
] as const;

function InlineIcon({
  kind,
  className,
}: {
  kind: "close" | "eye-off" | "layers" | "enter" | "filter";
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {kind === "close" && <path d="m7 7 10 10M17 7 7 17" />}
      {kind === "filter" && <path d="M4 6.5h16M7 12h10M10 17.5h4" />}
      {kind === "eye-off" && (
        <>
          <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
          <path d="M10.7 5.1A10.5 10.5 0 0 1 12 5c7 0 10 7 10 7a13 13 0 0 1-1.7 2.7M6.6 6.6A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
          <path d="M2 2l20 20" />
        </>
      )}
      {kind === "enter" && (
        <>
          <path d="M18 5v7a3 3 0 0 1-3 3H6" />
          <path d="m9 11-4 4 4 4" />
        </>
      )}
      {kind === "layers" && (
        <>
          <path d="m12 3 9 5-9 5-9-5 9-5Z" />
          <path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
        </>
      )}
    </svg>
  );
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  return (
    <>
      {splitHighlightSegments(text, query).map((segment, index) =>
        segment.matched ? (
          <mark key={index} className="rounded-[3px] bg-primary/15 px-0.5 text-fg">
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}

export default function TitleBarSearch() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();

  const archives = useArchiveStore((s) => s.archives);
  const dataLoadComplete = useArchiveStore((s) => s.dataLoadComplete);
  const loadArchives = useArchiveStore((s) => s.load);
  const archiveDifficulty = useArchiveStore((s) => s.archiveDifficulty);
  const visibility = useArchiveStore((s) => s.visibility);
  const setArchiveDifficulty = useArchiveStore((s) => s.setArchiveDifficulty);
  const setVisibility = useArchiveStore((s) => s.setVisibility);

  const activeFilterCount = Number(Boolean(archiveDifficulty)) + Number(Boolean(visibility));

  const rootRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const contentClipRef = useRef<HTMLDivElement>(null);
  const resultsLayerRef = useRef<HTMLDivElement>(null);
  const filterLayerRef = useRef<HTMLDivElement>(null);
  const dividerRef = useRef<HTMLDivElement>(null);
  const clusterRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<MorphController | null>(null);
  const openRef = useRef(false);
  const [skipRowAnim, setSkipRowAnim] = useState(false);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const [open, setOpen] = useState(false);
  const [filterMode, setFilterMode] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadingData, setLoadingData] = useState(false);

  const openSearch = useCallback(() => {
    openRef.current = true;
    setSkipRowAnim(false);
    // Results view must be in place from the very first frame — never cross-fade in from
    // a filter view that was still fading out while the capsule collapsed.
    controllerRef.current?.snapFilterMode(false);
    setFilterMode(false);
    setOpen(true);
    setActiveIndex(0);
  }, []);

  const openFilterPanel = useCallback(() => {
    openRef.current = true;
    setSkipRowAnim(true);
    // Snap (not tween) to the filter view before the capsule opens, so the first frame is
    // already the filter panel: no results flash, no "open results then jump to filter".
    controllerRef.current?.snapFilterMode(true);
    setFilterMode(true);
    setOpen(true);
    setActiveIndex(0);
  }, []);

  const closeSearch = useCallback(() => {
    openRef.current = false;
    setOpen(false);
    setFilterMode(false);
    setQuery("");
    setActiveIndex(0);
    inputRef.current?.blur();
  }, []);

  const exitFilterMode = useCallback(() => {
    setSkipRowAnim(true);
    setFilterMode(false);
  }, []);

  // Single Apple chrome ease-out (CHROME_TRANSITION) drives the capsule outline:
  // one-direction deceleration, no S-loop or bounce, interruptible mid-flight.
  // Content layers only ever use pure translate3d + opacity (cached bitmaps).
  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    const row = rowRef.current;
    const contentClip = contentClipRef.current;
    const resultsLayer = resultsLayerRef.current;
    const filterLayer = filterLayerRef.current;
    const divider = dividerRef.current;
    const cluster = clusterRef.current;
    if (!surface || !row || !contentClip || !resultsLayer || !filterLayer || !divider || !cluster) return;

    const progress = createTween(0);
    const openHeight = createTween(356);
    const mix = createTween(0, easeInOutCubic);
    const tweens = [progress, openHeight, mix];

    let rafId: number | null = null;
    let vw = window.innerWidth;
    let closedW = Math.min(SEARCH_LAYOUT.closedWidth, vw * 0.36);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const applyFrame = () => {
      const p = progress.value;
      const targetH = openHeight.value;
      const fullW = Math.min(SEARCH_LAYOUT.maxWidth, vw - 32);
      const w = Math.max(32, closedW + (fullW - closedW) * p);
      const h = Math.max(16, CLOSED_HEIGHT + (targetH - CLOSED_HEIGHT) * p);
      const x = (vw - w) / 2;
      const y = CLOSED_TOP + (OPEN_TOP - CLOSED_TOP) * p;

      // Surface owns its own shadow, so elevation tracks the capsule geometry with no jump.
      surface.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      surface.style.width = `${w}px`;
      surface.style.height = `${h}px`;

      // Input row: pure translateX, fixed layout width, screen Y fixed at ROW_SCREEN_TOP.
      row.style.transform = `translate3d(${x}px, 0, 0)`;

      // Right controls ride the capsule right edge via translation only.
      cluster.style.transform = `translate3d(${x + w - CLUSTER_WIDTH - CONTENT_INSET}px, 0, 0)`;

      // Clip wrapper tracks the capsule interior every frame; children can never spill outside it.
      const capsuleBottom = y + h;
      contentClip.style.transform = `translate3d(${x + 1}px, 0, 0)`;
      contentClip.style.width = `${Math.max(0, w - 2)}px`;
      contentClip.style.height = `${Math.max(0, capsuleBottom - RESULTS_TOP - 1)}px`;
      contentClip.style.borderRadius = `0 0 ${SEARCH_LAYOUT.radius - 1}px ${SEARCH_LAYOUT.radius - 1}px`;
      contentClip.style.pointerEvents = openRef.current ? "auto" : "none";

      // Pure continuous functions of one scalar (mix in [0, 1]): reversing mid-flight is seamless.
      const m = mix.value;
      const resultsOpacity = Math.min(1, Math.max(0, 1 - m * 1.45));
      const filterOpacity = Math.min(1, Math.max(0, (m - 0.28) / 0.72));

      resultsLayer.style.opacity = String(resultsOpacity);
      resultsLayer.style.transform = `translate3d(0, ${-20 * m}px, 0)`;
      resultsLayer.style.pointerEvents = m < 0.5 && openRef.current ? "auto" : "none";

      filterLayer.style.opacity = String(filterOpacity);
      filterLayer.style.transform = `translate3d(0, ${26 * (1 - m)}px, 0)`;
      filterLayer.style.pointerEvents = m >= 0.5 && openRef.current ? "auto" : "none";

      divider.style.transform = `translate3d(${x + CONTENT_INSET}px, 0, 0) scaleX(${Math.max(0, w - CONTENT_INSET * 2)})`;
      divider.style.opacity = String(Math.min(1, Math.max(0, (capsuleBottom - RESULTS_TOP) / 16)));
    };

    const tick = (now: number) => {
      const done = sampleTweensFrame(tweens, now);
      applyFrame();
      if (done) {
        rafId = null;
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (reducedMotion) {
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = null;
        tweens.forEach((tween) => {
          tween.value = tween.to;
          tween.duration = 0;
        });
        applyFrame();
        return;
      }
      if (rafId === null) rafId = requestAnimationFrame(tick);
    };

    const onResize = () => {
      vw = window.innerWidth;
      closedW = Math.min(SEARCH_LAYOUT.closedWidth, vw * 0.36);
      applyFrame();
    };

    applyFrame();
    window.addEventListener("resize", onResize);

    const controller: MorphController = {
      setOpen: (nextOpen) => {
        const now = performance.now();
        const duration = nextOpen ? MORPH_OPEN_MS : MORPH_CLOSE_MS;
        retargetTween(progress, nextOpen ? 1 : 0, now, duration);
        start();
      },
      setTargetHeight: (height) => {
        if (!openRef.current) {
          // Collapsing (or already closed): never chase a new height against the collapse —
          // that would make the capsule bulge on its way down. Adopt it silently once shut.
          if (progress.value === 0) {
            openHeight.value = height;
            openHeight.from = height;
            openHeight.to = height;
            openHeight.duration = 0;
            applyFrame();
          }
          return;
        }
        // First frame of an opening morph: start at the destination height, otherwise the
        // capsule would overshoot to a stale height before shrinking back.
        if (progress.value === 0) {
          openHeight.value = height;
          openHeight.from = height;
          openHeight.to = height;
          openHeight.duration = 0;
          applyFrame();
          return;
        }
        // Always retarget from current height — never reuse stale start/to mid-flight (causes jumps).
        retargetTween(openHeight, height, performance.now(), MORPH_OPEN_MS);
        start();
      },
      setFilterMode: (nextFilterMode) => {
        const target = nextFilterMode ? 1 : 0;
        const distance = Math.abs(target - mix.value);
        // Distance-proportional duration: a half-way reversal finishes quickly and smoothly.
        const duration = Math.max(110, 340 * distance);
        retargetTween(mix, target, performance.now(), duration);
        start();
      },
      snapFilterMode: (nextFilterMode) => {
        const target = nextFilterMode ? 1 : 0;
        mix.value = target;
        mix.from = target;
        mix.to = target;
        mix.duration = 0;
        applyFrame();
      },
      dispose: () => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        window.removeEventListener("resize", onResize);
      },
    };
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const input = inputRef.current;
    // Pointer clicks focus natively at mousedown; only keyboard/shortcut opens need
    // programmatic focus, deferred past the first launch frame to avoid IME setup stalls.
    if (document.activeElement === input) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => input?.focus({ preventScroll: true }));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [open]);

  useEffect(() => {
    const onOpenRequest = (event: Event) => {
      const mode = (event as CustomEvent<{ mode?: string }>).detail?.mode;
      if (mode === "toggle" && openRef.current) closeSearch();
      else openSearch();
    };
    window.addEventListener("open-global-search", onOpenRequest);
    return () => window.removeEventListener("open-global-search", onOpenRequest);
  }, [closeSearch, openSearch]);

  useEffect(() => {
    if (openRef.current) closeSearch();
  }, [location.pathname, closeSearch]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) closeSearch();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, closeSearch]);

  useEffect(() => {
    if (!open || dataLoadComplete) return;
    setLoadingData(true);
    void loadArchives({ silent: true }).finally(() => setLoadingData(false));
  }, [open, dataLoadComplete, loadArchives]);

  const getLabels = useCallback(
    (archive: ArchiveData) => ({
      levelName: t(`LevelName_Display.${archive.currentLevel}`, archive.currentLevel),
      difficulty: t(`createArchive.difficultyLevels.${archive.archiveDifficulty}`, archive.archiveDifficulty),
      difficultyLong: t(`archiveCard.${archive.archiveDifficulty}`, archive.archiveDifficulty),
      visibility: t(archive.isVisible ? "archiveSearch.visible" : "archiveSearch.hidden"),
    }),
    [t],
  );

  const results = useMemo(() => {
    const facetMatched = archives.filter((a) => {
      if (archiveDifficulty && a.archiveDifficulty !== archiveDifficulty) return false;
      if (visibility === "visible" && !a.isVisible) return false;
      if (visibility === "hidden" && a.isVisible) return false;
      return true;
    });
    return searchArchives(facetMatched, query, getLabels, MAX_RESULTS);
  }, [archives, archiveDifficulty, visibility, query, getLabels]);

  const selectedIndex = results.length === 0 ? -1 : Math.min(activeIndex, results.length - 1);
  const showSkeleton = loadingData && results.length === 0;
  const tokens = tokenizeSearchQuery(query);

  // Original height formula for results; compact fixed height only while the filter panel is shown.
  const itemCount = showSkeleton ? MAX_RESULTS : results.length;
  const openCardHeight = filterMode
    ? ROW_HEIGHT + FILTER_PANEL_HEIGHT
    : itemCount === 0
      ? ROW_HEIGHT + EMPTY_INNER_HEIGHT + RESULT_LIST_PADDING * 2
      : ROW_HEIGHT + RESULT_LIST_PADDING * 2 + RESULT_ROW_HEIGHT * itemCount + RESULT_GAP * (itemCount - 1);

  useLayoutEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    controller.setOpen(open);
    // Opening (or the result count changing while open) always targets the height of the view
    // that is about to be shown, so a closed→filter open never overshoots through results height.
    if (open) controller.setTargetHeight(openCardHeight);
  }, [open, openCardHeight]);

  useLayoutEffect(() => {
    controllerRef.current?.setFilterMode(filterMode);
  }, [filterMode]);

  const openArchive = useCallback(
    (archive: ArchiveData) => {
      closeSearch();
      navigate(`/edit-archive/${archive.id}`);
    },
    [closeSearch, navigate],
  );

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (filterMode) exitFilterMode();
      else closeSearch();
    } else if (event.key === "ArrowDown") {
      if (filterMode) return;
      event.preventDefault();
      if (results.length > 0) setActiveIndex((index) => (index + 1) % results.length);
    } else if (event.key === "ArrowUp") {
      if (filterMode) return;
      event.preventDefault();
      if (results.length > 0) setActiveIndex((index) => (index - 1 + results.length) % results.length);
    } else if (event.key === "Enter") {
      if (filterMode) {
        event.preventDefault();
        exitFilterMode();
      } else if (selectedIndex >= 0 && results[selectedIndex]) {
        event.preventDefault();
        openArchive(results[selectedIndex]);
      }
    } else if (event.key === "Tab") {
      closeSearch();
    }
  };

  const closedInitialWidth =
    typeof window !== "undefined"
      ? Math.min(SEARCH_LAYOUT.closedWidth, window.innerWidth * 0.36)
      : SEARCH_LAYOUT.closedWidth;

  return (
    <>
      <div
        aria-hidden="true"
        onMouseDown={(e) => e.preventDefault()}
        style={{ top: TITLEBAR_HEIGHT }}
        className={cn(
          "fixed inset-x-0 bottom-0 z-[270] bg-black/[0.12] transition-[opacity,visibility] duration-150 ease-out",
          open ? "visible opacity-100" : "invisible opacity-0",
        )}
      />

      <div
        ref={rootRef}
        data-tauri-drag-region="false"
        className="pointer-events-none fixed inset-x-0 top-0 z-[280] select-none"
      >
        <div
          id="titlebar-search-surface"
          ref={surfaceRef}
          aria-hidden="true"
          style={{
            borderRadius: SEARCH_LAYOUT.radius,
            backgroundColor: "var(--bg-elevated)",
            border: "1px solid rgba(128, 122, 112, 0.22)",
            boxShadow: "0 16px 40px -14px rgba(0, 0, 0, 0.24), 0 2px 8px rgba(0, 0, 0, 0.04)",
            width: closedInitialWidth,
            height: CLOSED_HEIGHT,
          }}
          className="pointer-events-none fixed top-0 left-0"
        />

        <div
          ref={dividerRef}
          aria-hidden="true"
          style={{ top: RESULTS_TOP - 1, opacity: 0, width: 1, transformOrigin: "0 0" }}
          className="pointer-events-none fixed left-0 h-px bg-line will-change-transform"
        />

        <div
          ref={rowRef}
          style={{ top: ROW_SCREEN_TOP, height: ROW_HEIGHT, width: OPEN_WIDTH_CSS }}
          className="pointer-events-none fixed left-0 z-10 flex items-center gap-2 pr-[96px] pl-3 will-change-transform"
        >
          <span
            onClick={() => {
              if (!open) openSearch();
            }}
            className="pointer-events-auto relative flex h-5 w-5 shrink-0 cursor-text items-center justify-center"
          >
            <span
              aria-hidden="true"
              className={cn(
                "absolute -inset-1 rounded-full bg-primary/12 transition-opacity duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)]",
                open ? "opacity-100" : "opacity-0",
              )}
            />
            <SidebarGlyph
              name="search"
              strokeWidth={1.85}
              className={cn(
                "relative h-4 w-4 transition-colors duration-200",
                open ? "text-primary" : "text-fg-tertiary",
              )}
            />
            {!open && activeFilterCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-elevated"
              />
            )}
          </span>

          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls="titlebar-search-listbox"
            aria-autocomplete="list"
            aria-activedescendant={
              open && selectedIndex >= 0 ? `titlebar-search-option-${results[selectedIndex].id}` : undefined
            }
            aria-label={t("titlebar.searchPlaceholder")}
            value={query}
            readOnly={!open}
            onFocus={() => {
              if (!openRef.current) openSearch();
            }}
            onClick={() => {
              if (!openRef.current) openSearch();
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={t("titlebar.searchPlaceholder")}
            spellCheck={false}
            autoComplete="off"
            className={cn(
              "pointer-events-auto cursor-text bg-transparent text-[13px] font-normal text-fg outline-none placeholder:text-fg-tertiary",
              open ? "min-w-0 flex-1" : "w-[168px] shrink-0",
            )}
          />
        </div>

        {/* Clip wrapper tracks the capsule interior every frame; children can never spill outside it. */}
        <div
          ref={contentClipRef}
          style={{ top: RESULTS_TOP, height: 0, overflow: "hidden" }}
          className="pointer-events-none fixed left-0 will-change-transform"
        >
          {/* On-demand filter panel: driven by shared scalar mix (interruptible in applyFrame). */}
          <div
            ref={filterLayerRef}
            data-search-view="filter"
            style={{ opacity: 0 }}
            className="absolute top-0 left-0 w-full will-change-transform"
          >
            <div
              aria-hidden={!open || !filterMode}
              inert={!open || !filterMode}
              style={{ height: FILTER_PANEL_HEIGHT }}
              className="px-4 py-3 text-fg"
            >
              <div className="flex h-6 items-center justify-between">
                <span className="text-[11px] font-medium text-fg-tertiary">{t("archiveSearch.difficulty")}</span>
                <div className="flex items-center gap-1">
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setArchiveDifficulty("");
                        setVisibility("");
                        setActiveIndex(0);
                      }}
                      className="h-6 rounded-[8px] px-2 text-[11px] font-medium text-primary transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary/[0.08]"
                    >
                      {t("archiveSearch.clearFilters")}
                    </button>
                  )}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      exitFilterMode();
                      inputRef.current?.focus({ preventScroll: true });
                    }}
                    aria-label={t("common.close")}
                    title={t("common.close")}
                    className="flex h-6 w-6 items-center justify-center rounded-[8px] text-fg-tertiary transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06] hover:text-fg"
                  >
                    <InlineIcon kind="close" className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div
                className="mt-2 grid h-8 grid-cols-5 gap-1 rounded-[10px] bg-fg/[0.05] p-1"
                role="group"
                aria-label={t("archiveSearch.difficulty")}
              >
                {DIFFICULTY_OPTIONS.map((value) => {
                  const selected = archiveDifficulty === value;
                  return (
                    <button
                      key={value || "all"}
                      type="button"
                      aria-pressed={selected}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setArchiveDifficulty(value);
                        setActiveIndex(0);
                      }}
                      className={cn(
                        "h-6 rounded-[8px] text-[12px] font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
                        selected
                          ? "bg-elevated text-fg shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
                          : "text-fg-secondary hover:text-fg",
                      )}
                    >
                      {value ? t(`createArchive.difficultyLevels.${value}`) : t("archiveSearch.all")}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 flex h-4 items-center text-[11px] leading-4 font-medium text-fg-tertiary">
                {t("archiveSearch.status")}
              </div>
              <div
                className="mt-2 grid h-8 grid-cols-3 gap-1 rounded-[10px] bg-fg/[0.05] p-1"
                role="group"
                aria-label={t("archiveSearch.status")}
              >
                {VISIBILITY_OPTIONS.map((item) => {
                  const selected = visibility === item.value;
                  return (
                    <button
                      key={item.value || "all"}
                      type="button"
                      aria-pressed={selected}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setVisibility(item.value);
                        setActiveIndex(0);
                      }}
                      className={cn(
                        "h-6 rounded-[8px] text-[12px] font-medium transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
                        selected
                          ? "bg-elevated text-fg shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
                          : "text-fg-secondary hover:text-fg",
                      )}
                    >
                      {t(item.key)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            ref={resultsLayerRef}
            data-search-view="results"
            style={{ opacity: 0 }}
            className="absolute top-0 left-0 w-full will-change-transform"
          >
            <div aria-hidden={!open || filterMode} inert={!open || filterMode}>
              {showSkeleton ? (
                <div className="space-y-2 p-2" aria-busy="true">
                  {[0, 1, 2, 3, 4].map((row) => (
                    <div key={row} className="flex h-14 items-center gap-3 rounded-[11px] px-2">
                      <div className="h-10 w-16 shrink-0 animate-pulse rounded-[8px] bg-fg/[0.06]" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3 w-2/5 animate-pulse rounded-full bg-fg/[0.07]" />
                        <div className="h-2.5 w-1/4 animate-pulse rounded-full bg-fg/[0.05]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : results.length === 0 ? (
                <div className="p-2">
                  <div
                    style={{ height: EMPTY_INNER_HEIGHT }}
                    className="flex flex-col items-center justify-center gap-3 text-fg-tertiary"
                  >
                    <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-fg/[0.045]">
                      <SidebarGlyph name="search" strokeWidth={1.6} className="h-5 w-5 opacity-70" />
                      <span className="absolute h-[1.5px] w-5 rotate-45 rounded-full bg-fg-tertiary" />
                    </span>
                    <p className="text-[12px] text-fg-secondary">{t("archiveSearch.noResults")}</p>
                  </div>
                </div>
              ) : (
                <div
                  key={open ? "open" : "closed"}
                  id="titlebar-search-listbox"
                  role="listbox"
                  className="space-y-2 p-2"
                >
                  {results.map((archive, index) => {
                    const active = index === selectedIndex;
                    const title = archive.displayName || archive.name;
                    const levelName = t(`LevelName_Display.${archive.currentLevel}`, archive.currentLevel);
                    const difficultyLabel = t(
                      `createArchive.difficultyLevels.${archive.archiveDifficulty}`,
                      archive.archiveDifficulty,
                    );

                    return (
                      <button
                        key={`${archive.id}-${archive.path}`}
                        ref={(node) => {
                          if (node) itemRefs.current.set(String(archive.id), node);
                          else itemRefs.current.delete(String(archive.id));
                        }}
                        id={`titlebar-search-option-${archive.id}`}
                        type="button"
                        role="option"
                        aria-selected={active}
                        tabIndex={-1}
                        title={archive.displayName ? `${archive.displayName} · ${archive.name}` : archive.name}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => openArchive(archive)}
                        style={{ animationDelay: `${index * 20}ms`, animationFillMode: "backwards" }}
                        className={cn(
                          "relative flex h-14 w-full items-center gap-3 overflow-hidden rounded-[11px] px-2 text-left transition-colors duration-100",
                          !skipRowAnim && "animate-[searchResultIn_0.28s_cubic-bezier(0.32,0.72,0,1)]",
                          active ? "bg-primary/[0.1]" : "bg-transparent",
                        )}
                      >
                        {active && (
                          <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-primary" />
                        )}

                        <span className="relative h-10 w-16 shrink-0 overflow-hidden rounded-[8px] bg-surface-2 ring-1 ring-fg/[0.07]">
                          <span className="absolute inset-0 flex items-center justify-center text-fg-tertiary/70">
                            <InlineIcon kind="layers" className="h-4 w-4" />
                          </span>
                          <img
                            src={getLevelImage(archive.currentLevel)}
                            alt=""
                            loading="eager"
                            decoding="async"
                            draggable={false}
                            onError={(e) => {
                              e.currentTarget.style.opacity = "0";
                            }}
                            className="relative h-full w-full object-cover"
                          />
                        </span>

                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1">
                            <span className="truncate text-[13px] font-medium text-fg">
                              <HighlightedText text={title} query={query} />
                            </span>
                            {!archive.isVisible && (
                              <span title={t("archiveSearch.hidden")} className="shrink-0 text-fg-tertiary">
                                <InlineIcon kind="eye-off" className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </span>
                          <span className="mt-1 flex items-center gap-1 text-[11px] text-fg-tertiary">
                            <span className="truncate">
                              <HighlightedText text={levelName} query={query} />
                            </span>
                            <span aria-hidden="true" className="shrink-0 opacity-50">
                              ·
                            </span>
                            <span className="flex shrink-0 items-center gap-1">
                              <span
                                className={cn(
                                  "h-1.5 w-1.5 rounded-full",
                                  DIFFICULTY_DOT[archive.archiveDifficulty] ?? "bg-fg-tertiary",
                                )}
                              />
                              <span>{difficultyLabel}</span>
                            </span>
                            {tokens.length > 0 &&
                              archive.name !== title &&
                              splitHighlightSegments(archive.name, query).some((s) => s.matched) && (
                                <>
                                  <span aria-hidden="true" className="shrink-0 opacity-40">
                                    ·
                                  </span>
                                  <span className="max-w-[110px] truncate font-mono text-[10px] opacity-85">
                                    <HighlightedText text={archive.name} query={query} />
                                  </span>
                                </>
                              )}
                          </span>
                        </span>

                        <span
                          aria-hidden="true"
                          className={cn(
                            "flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] transition-opacity duration-100",
                            active ? "bg-primary/15 text-primary opacity-100" : "opacity-0",
                          )}
                        >
                          <InlineIcon kind="enter" className="h-3.5 w-3.5" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        <div
          ref={clusterRef}
          style={{ top: ROW_SCREEN_TOP, height: ROW_HEIGHT, width: CLUSTER_WIDTH }}
          className="pointer-events-auto fixed left-0 z-20 flex items-center justify-end gap-1"
        >
          {/* Order matters: every optional control sits LEFT of the filter button, so opening
              (ESC) or typing (clear) never knocks the filter button sideways. */}
          {open && query ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                setQuery("");
                setActiveIndex(0);
                inputRef.current?.focus({ preventScroll: true });
              }}
              title={t("titlebar.clearSearch")}
              aria-label={t("titlebar.clearSearch")}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-fg-tertiary transition-colors hover:bg-fg/[0.07] hover:text-fg"
            >
              <InlineIcon kind="close" className="h-3 w-3" />
            </button>
          ) : null}

          {/* Present from the very first open frame — no fade, no late pop-in. */}
          {open ? (
            <kbd
              aria-hidden="true"
              className="pointer-events-none flex h-4 shrink-0 items-center rounded-[4px] border border-fg/[0.09] bg-fg/[0.035] px-1 font-sans text-[9px] leading-none font-medium text-fg-tertiary"
            >
              ESC
            </kbd>
          ) : null}

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              if (!openRef.current) {
                // Closed → open straight into the filter view (never results first).
                openFilterPanel();
              } else if (filterMode) {
                exitFilterMode();
              } else {
                setSkipRowAnim(true);
                setFilterMode(true);
              }
              inputRef.current?.focus({ preventScroll: true });
            }}
            aria-label={t("archiveSearch.filter")}
            aria-expanded={open && filterMode}
            title={t("archiveSearch.filter")}
            className={cn(
              "relative flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] transition-colors duration-150",
              filterMode || activeFilterCount > 0
                ? "bg-primary/[0.12] text-primary"
                : "text-fg-tertiary hover:bg-fg/[0.07] hover:text-fg",
            )}
          >
            <InlineIcon kind="filter" className="h-3.5 w-3.5" />
            {activeFilterCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-3 min-w-3 items-center justify-center rounded-full bg-primary px-0.5 text-[8px] leading-none font-semibold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </>
  );
}
