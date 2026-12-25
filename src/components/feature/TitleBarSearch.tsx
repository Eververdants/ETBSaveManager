import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/lib/utils";
import { useArchiveStore } from "@/stores/archiveStore";
import type { ArchiveData } from "@/types";
import { getLevelImage } from "@/utils/levelUtils";
import { searchArchives, splitHighlightSegments, tokenizeSearchQuery } from "@/utils/archiveSearch";
import { easeChrome } from "@/utils/motion";
import SidebarGlyph from "@/components/layout/SidebarGlyph";
import { SEARCH_LAYOUT, TITLEBAR_HEIGHT } from "@/components/layout/chromeLayout";

const CLOSED_HEIGHT = SEARCH_LAYOUT.closedHeight;
const ROW_HEIGHT = SEARCH_LAYOUT.rowHeight;
const ROW_SCREEN_TOP = (TITLEBAR_HEIGHT - ROW_HEIGHT) / 2;
const RESULTS_TOP = ROW_SCREEN_TOP + ROW_HEIGHT;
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

interface Tween {
  value: number;
  from: number;
  to: number;
  start: number;
  duration: number;
}

function createTween(initial: number): Tween {
  return { value: initial, from: initial, to: initial, start: 0, duration: 0 };
}

/** Interruptible retarget from the current value — no jump when toggled mid-flight. */
function retarget(tween: Tween, to: number, now: number, duration: number): void {
  tween.from = tween.value;
  tween.to = to;
  tween.start = now;
  tween.duration = Math.max(1, duration);
}

/** Adjusts the destination mid-flight without restarting the easing clock. */
function updateTarget(tween: Tween, to: number): void {
  if (tween.duration > 0) {
    tween.to = to;
  } else {
    tween.value = to;
    tween.from = to;
    tween.to = to;
  }
}

function sampleTween(tween: Tween, now: number): boolean {
  if (tween.duration <= 0 || tween.value === tween.to) {
    tween.value = tween.to;
    return true;
  }
  const t = Math.min(1, Math.max(0, (now - tween.start) / tween.duration));
  tween.value = tween.from + (tween.to - tween.from) * easeChrome(t);
  if (t >= 1) {
    tween.value = tween.to;
    tween.duration = 0;
    return true;
  }
  return false;
}

interface MorphController {
  setOpen: (open: boolean) => void;
  setTargetHeight: (height: number) => void;
  dispose: () => void;
}

const DIFFICULTY_DOT: Record<string, string> = {
  easy: "bg-emerald-500",
  normal: "bg-sky-500",
  hard: "bg-amber-500",
  nightmare: "bg-rose-500",
};

function InlineIcon({ kind, className }: { kind: "close" | "eye-off" | "layers" | "enter"; className?: string }) {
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

  const rootRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const dividerRef = useRef<HTMLDivElement>(null);
  const resultsWrapRef = useRef<HTMLDivElement>(null);
  const clusterRef = useRef<HTMLDivElement>(null);
  const escRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<MorphController | null>(null);
  const openRef = useRef(false);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadingData, setLoadingData] = useState(false);

  const openSearch = useCallback(() => {
    openRef.current = true;
    setOpen(true);
    setActiveIndex(0);
  }, []);

  const closeSearch = useCallback(() => {
    openRef.current = false;
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
    inputRef.current?.blur();
  }, []);

  // Single Apple chrome ease-out (CHROME_TRANSITION) drives the capsule outline:
  // one-direction deceleration, no S-loop or bounce, interruptible mid-flight.
  // Content layers only ever use pure translate3d + opacity (cached bitmaps).
  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    const row = rowRef.current;
    const divider = dividerRef.current;
    const resultsWrap = resultsWrapRef.current;
    const cluster = clusterRef.current;
    const esc = escRef.current;
    if (!surface || !row || !divider || !resultsWrap || !cluster || !esc) return;

    const progress = createTween(0);
    const openHeight = createTween(356);
    const alpha = createTween(0);
    const tweens = [progress, openHeight, alpha];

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

      // Results sit at final centred position and fade in ONLY after enclosed by the outline.
      const capsuleBottom = y + h;
      const targetLastRowBottom = OPEN_TOP + targetH - RESULT_LIST_PADDING;
      const reveal = Math.min(1, Math.max(0, (capsuleBottom - targetLastRowBottom) / RESULT_GAP));
      resultsWrap.style.opacity = String(reveal);
      resultsWrap.style.pointerEvents = reveal > 0.2 && openRef.current ? "auto" : "none";
      resultsWrap.style.transform = `translate3d(${(vw - fullW) / 2}px, 0, 0)`;

      divider.style.transform = `translate3d(${x + CONTENT_INSET}px, 0, 0) scaleX(${Math.max(0, w - CONTENT_INSET * 2)})`;
      divider.style.opacity = String(Math.min(1, Math.max(0, (capsuleBottom - RESULTS_TOP) / 16)));

      esc.style.opacity = String(Math.min(1, Math.max(0, alpha.value)));
    };

    const tick = (now: number) => {
      const done = tweens.every((tween) => sampleTween(tween, now));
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
        retarget(progress, nextOpen ? 1 : 0, now, duration);
        retarget(alpha, nextOpen ? 1 : 0, now, nextOpen ? 220 : 150);
        start();
      },
      setTargetHeight: (height) => {
        // Keep the existing easing clock when height changes mid-flight so
        // width/height never develop a secondary acceleration wave.
        if (openHeight.duration > 0) updateTarget(openHeight, height);
        else retarget(openHeight, height, performance.now(), MORPH_OPEN_MS);
        start();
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

  useLayoutEffect(() => {
    controllerRef.current?.setOpen(open);
  }, [open]);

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

  const results = searchArchives(
    archives,
    query,
    (archive) => ({
      levelName: t(`LevelName_Display.${archive.currentLevel}`, archive.currentLevel),
      difficulty: t(`createArchive.difficultyLevels.${archive.archiveDifficulty}`, archive.archiveDifficulty),
      difficultyLong: t(`archiveCard.${archive.archiveDifficulty}`, archive.archiveDifficulty),
      visibility: t(archive.isVisible ? "archiveSearch.visible" : "archiveSearch.hidden"),
    }),
    MAX_RESULTS,
  );

  const selectedIndex = results.length === 0 ? -1 : Math.min(activeIndex, results.length - 1);
  const showSkeleton = loadingData && results.length === 0;
  const tokens = tokenizeSearchQuery(query);

  // Exact height: row(40) + list padding(8 + 8) + n*56 + (n-1)*8.
  const itemCount = showSkeleton ? MAX_RESULTS : results.length;
  const openCardHeight =
    itemCount === 0
      ? ROW_HEIGHT + EMPTY_INNER_HEIGHT + RESULT_LIST_PADDING * 2
      : ROW_HEIGHT +
        RESULT_LIST_PADDING * 2 +
        RESULT_ROW_HEIGHT * itemCount +
        RESULT_GAP * (itemCount - 1);

  useLayoutEffect(() => {
    controllerRef.current?.setTargetHeight(openCardHeight);
  }, [openCardHeight]);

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
      closeSearch();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (results.length > 0) setActiveIndex((index) => (index + 1) % results.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (results.length > 0) setActiveIndex((index) => (index - 1 + results.length) % results.length);
    } else if (event.key === "Enter") {
      if (selectedIndex >= 0 && results[selectedIndex]) {
        event.preventDefault();
        openArchive(results[selectedIndex]);
      }
    } else if (event.key === "Tab") {
      closeSearch();
    }
  };

  const closedInitialWidth =
    typeof window !== "undefined" ? Math.min(SEARCH_LAYOUT.closedWidth, window.innerWidth * 0.36) : SEARCH_LAYOUT.closedWidth;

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
          className="pointer-events-none fixed left-0 z-10 flex items-center gap-2 pr-[76px] pl-3 will-change-transform"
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
              open ? "min-w-0 flex-1" : "w-[196px] shrink-0",
            )}
          />
        </div>

        <div
          ref={resultsWrapRef}
          style={{ top: RESULTS_TOP, width: OPEN_WIDTH_CSS, opacity: 0 }}
          className="fixed left-0 will-change-opacity"
        >
          <div aria-hidden={!open}>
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
                        "relative flex h-14 w-full animate-[searchResultIn_0.28s_cubic-bezier(0.32,0.72,0,1)] items-center gap-3 overflow-hidden rounded-[11px] px-2 text-left transition-colors duration-100",
                        active ? "bg-primary/[0.1]" : "bg-transparent",
                      )}
                    >
                      {active && <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-primary" />}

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

        <div
          ref={clusterRef}
          style={{ top: ROW_SCREEN_TOP, height: ROW_HEIGHT, width: CLUSTER_WIDTH }}
          className="pointer-events-auto fixed left-0 z-20 flex items-center justify-end gap-1"
        >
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
          <kbd
            ref={escRef}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className="pointer-events-none flex h-4 shrink-0 items-center rounded-[4px] border border-fg/[0.09] bg-fg/[0.035] px-1 font-sans text-[9px] leading-none font-medium text-fg-tertiary"
          >
            ESC
          </kbd>
        </div>
      </div>
    </>
  );
}
