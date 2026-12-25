import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { useI18n } from "@/i18n/loader";
import { useAppStore } from "@/stores/appStore";
import { CHROME_TRANSITION, DOCK_LAYOUT, SIDEBAR_LAYOUT } from "@/components/layout/chromeLayout";
import ArchiveSearchFilter, { FILTER_PANEL_HEIGHT } from "@/components/archive/ArchiveSearchFilter";
import { easeChrome } from "@/utils/motion";
import { cn } from "@/lib/utils";

export type ArchiveSortMode = "recent" | "name" | "level";
export type ArchiveGridDensity = "comfortable" | "compact";

type PanelKind = "filter" | "sort";
type DockGlyphKind =
  | "filter"
  | "sort"
  | "refresh"
  | "folder"
  | "select"
  | "trash"
  | "eye"
  | "eye-off"
  | "clock"
  | "text"
  | "layers"
  | "grid-comfortable"
  | "grid-compact"
  | "close";

function DockGlyph({ kind, className }: { kind: DockGlyphKind; className?: string }) {
  let content: ReactNode;
  if (kind === "filter") {
    content = <path d="M4 6.5h16M7 12h10M10 17.5h4" />;
  } else if (kind === "sort") {
    content = <path d="M7 5v14m0 0-3-3m3 3 3-3M17 19V5m0 0-3 3m3-3 3 3" />;
  } else if (kind === "refresh") {
    content = (
      <>
        <path d="M20 11a8 8 0 1 0-2.34 5.66" />
        <path d="M20 4v7h-7" />
      </>
    );
  } else if (kind === "folder") {
    content = (
      <path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h3.8l2 2H18a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 18 19H6a2.5 2.5 0 0 1-2.5-2.5v-9Z" />
    );
  } else if (kind === "select") {
    content = (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="m8.4 12.1 2.3 2.3 4.9-4.9" />
      </>
    );
  } else if (kind === "eye") {
    content = (
      <>
        <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    );
  } else if (kind === "eye-off") {
    content = (
      <>
        <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
        <path d="M10.7 5.1A10.5 10.5 0 0 1 12 5c7 0 10 7 10 7a13 13 0 0 1-1.7 2.7M6.6 6.6A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
        <path d="M3 3l18 18" />
      </>
    );
  } else if (kind === "clock") {
    content = (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </>
    );
  } else if (kind === "text") {
    content = <path d="M5 7h14M5 12h10M5 17h7" />;
  } else if (kind === "layers") {
    content = (
      <>
        <path d="m12 3.5 8 4.5-8 4.5-8-4.5 8-4.5Z" />
        <path d="m4 12.5 8 4.5 8-4.5M4 16.5l8 4.5 8-4.5" />
      </>
    );
  } else if (kind === "trash") {
    content = (
      <>
        <path d="M4 7h16M9 7V4.5h6V7M6.5 7l.8 12.2A2 2 0 0 0 9.3 21h5.4a2 2 0 0 0 2-1.8L17.5 7" />
        <path d="M10 11v6M14 11v6" />
      </>
    );
  } else if (kind === "close") {
    content = <path d="m7 7 10 10M17 7 7 17" />;
  } else if (kind === "grid-comfortable") {
    content = (
      <>
        <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
        <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
        <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
        <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
      </>
    );
  } else {
    content = (
      <>
        <rect x="3.5" y="4" width="4.5" height="4.5" rx="1" />
        <rect x="9.75" y="4" width="4.5" height="4.5" rx="1" />
        <rect x="16" y="4" width="4.5" height="4.5" rx="1" />
        <rect x="3.5" y="10.5" width="4.5" height="4.5" rx="1" />
        <rect x="9.75" y="10.5" width="4.5" height="4.5" rx="1" />
        <rect x="16" y="10.5" width="4.5" height="4.5" rx="1" />
        <rect x="3.5" y="17" width="4.5" height="3" rx="1" />
        <rect x="9.75" y="17" width="4.5" height="3" rx="1" />
        <rect x="16" y="17" width="4.5" height="3" rx="1" />
      </>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {content}
    </svg>
  );
}

function DockIconButton({
  label,
  onClick,
  spinning = false,
  glyph,
}: {
  label: string;
  onClick: () => void;
  spinning?: boolean;
  glyph: DockGlyphKind;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex h-8 w-8 items-center justify-center rounded-[10px] text-fg-secondary transition-[background-color,color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06] hover:text-fg active:scale-95"
    >
      <DockGlyph kind={glyph} className={cn("h-4 w-4", spinning && "animate-spin")} />
    </button>
  );
}

const EASE_CHROME_CSS = "cubic-bezier(0.32,0.72,0,1)";
const ROW_HEIGHT = DOCK_LAYOUT.rowHeight;
const SORT_PANEL_HEIGHT = 120;
const MORPH_OPEN_MS = 280;
const MORPH_CLOSE_MS = 200;

// Exact material parity with TitleBarSearch's capsule surface.
const DOCK_SURFACE: CSSProperties = {
  backgroundColor: "var(--bg-elevated)",
  border: "1px solid rgba(128, 122, 112, 0.22)",
  boxShadow: "0 16px 40px -14px rgba(0, 0, 0, 0.24), 0 2px 8px rgba(0, 0, 0, 0.04)",
  borderRadius: DOCK_LAYOUT.radius,
};

interface HeightTween {
  value: number;
  from: number;
  to: number;
  start: number;
  duration: number;
}

function targetHeightFor(panel: PanelKind | null): number {
  // +2 accounts for top/bottom 1px borders (absolute children lay out in the padding box).
  if (panel === "filter") return ROW_HEIGHT + 3 + FILTER_PANEL_HEIGHT;
  if (panel === "sort") return ROW_HEIGHT + 3 + SORT_PANEL_HEIGHT;
  return ROW_HEIGHT;
}

export interface FloatingActionButtonProps {
  sortBy: ArchiveSortMode;
  onSortChange: (value: ArchiveSortMode) => void;
  gridDensity: ArchiveGridDensity;
  onGridDensityChange: (value: ArchiveGridDensity) => void;
  archiveDifficulty: string;
  onArchiveDifficultyChange: (value: string) => void;
  visibility: string;
  onVisibilityChange: (value: string) => void;
  onClearFilters: () => void;
  multiSelect: boolean;
  isAllSelected: boolean;
  selectedCount: number;
  batchTargetVisible: boolean;
  onToggleMultiSelect: () => void;
  onExitMultiSelect: () => void;
  onToggleSelectAll: () => void;
  onBatchVisibility: () => void;
  onBatchDelete: () => void;
  onRefresh: () => void;
  refreshing?: boolean;
  batchOperating?: boolean;
  onOpenFolder: () => void;
}

/**
 * Single contextual floating surface for the archive list.
 * Uses TitleBarSearch's material and upward surface-morph model: one outline,
 * one border, one shadow — panels grow out of the surface instead of floating
 * as separate popovers. Never duplicates global search or sidebar creation.
 */
export default function FloatingActionButton({
  sortBy,
  onSortChange,
  gridDensity,
  onGridDensityChange,
  archiveDifficulty,
  onArchiveDifficultyChange,
  visibility,
  onVisibilityChange,
  onClearFilters,
  multiSelect,
  isAllSelected,
  selectedCount,
  batchTargetVisible,
  onToggleMultiSelect,
  onExitMultiSelect,
  onToggleSelectAll,
  onBatchVisibility,
  onBatchDelete,
  onRefresh,
  refreshing = false,
  batchOperating = false,
  onOpenFolder,
}: FloatingActionButtonProps) {
  const { t } = useI18n();
  const dockRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const tweenApiRef = useRef<{ retarget: (height: number, duration: number) => void } | null>(null);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const sortTriggerRef = useRef<HTMLButtonElement>(null);
  const sortItemRefs = useRef<Array<HTMLButtonElement | null>>([null, null, null]);
  const [openPanel, setOpenPanel] = useState<PanelKind | null>(null);

  const sidebarVisible = useAppStore((s) => s.sidebarVisible);
  const sidebarPinned = useAppStore((s) => s.sidebarPinned);
  const sidebarOffset = sidebarVisible ? (sidebarPinned ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed) : 0;

  const activeFilterCount = Number(Boolean(archiveDifficulty)) + Number(Boolean(visibility));
  const sortFullLabel =
    sortBy === "name"
      ? t("archiveSearch.sortName")
      : sortBy === "level"
        ? t("archiveSearch.sortLevel")
        : t("archiveSearch.sortRecent");
  const sortLabel =
    sortBy === "name"
      ? t("archiveSearch.sortName")
      : sortBy === "level"
        ? t("archiveSearch.sortLevel")
        : t("archiveSearch.sortRecentShort");

  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tween: HeightTween = { value: ROW_HEIGHT, from: ROW_HEIGHT, to: ROW_HEIGHT, start: 0, duration: 0 };
    let rafId: number | null = null;

    const tick = (now: number) => {
      const elapsed = now - tween.start;
      if (tween.duration <= 0 || elapsed >= tween.duration) {
        tween.value = tween.to;
        tween.duration = 0;
      } else {
        const p = Math.min(1, Math.max(0, elapsed / tween.duration));
        tween.value = tween.from + (tween.to - tween.from) * easeChrome(p);
      }
      surface.style.height = `${Math.round(tween.value)}px`;
      if (tween.duration > 0) rafId = requestAnimationFrame(tick);
      else rafId = null;
    };

    tweenApiRef.current = {
      retarget: (height, duration) => {
        if (reducedMotion) {
          if (rafId !== null) cancelAnimationFrame(rafId);
          rafId = null;
          tween.value = height;
          tween.to = height;
          tween.duration = 0;
          surface.style.height = `${height}px`;
          return;
        }
        tween.from = tween.value;
        tween.to = height;
        tween.start = performance.now();
        tween.duration = Math.max(1, duration);
        if (rafId === null) rafId = requestAnimationFrame(tick);
      },
    };

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      tweenApiRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    tweenApiRef.current?.retarget(targetHeightFor(openPanel), openPanel ? MORPH_OPEN_MS : MORPH_CLOSE_MS);
  }, [openPanel]);

  useEffect(() => {
    setOpenPanel(null);
  }, [multiSelect]);

  useEffect(() => {
    if (!openPanel) return;
    const onPointerDown = (event: PointerEvent) => {
      if (dockRef.current && !dockRef.current.contains(event.target as Node)) setOpenPanel(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      const trigger = openPanel === "filter" ? filterTriggerRef.current : sortTriggerRef.current;
      setOpenPanel(null);
      trigger?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [openPanel]);

  const focusSortItem = (index: number) => {
    const normalized = (index + 3) % 3;
    sortItemRefs.current[normalized]?.focus({ preventScroll: true });
  };

  /**
   * The toolbar deliberately shows 4–8px gaps between controls. A click on one
   * of those gaps (or the row's 8px padding) would otherwise hit a non-button
   * and do nothing, so route it to the control whose edge is closest.
   */
  const handleToolbarGapClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>("button"),
    ).filter((button) => !button.disabled);
    if (buttons.length === 0) return;
    const pointerX = event.clientX;
    let nearest = buttons[0];
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const button of buttons) {
      const rect = button.getBoundingClientRect();
      const distance = Math.max(rect.left - pointerX, pointerX - rect.right, 0);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = button;
      }
    }
    nearest.focus({ preventScroll: true });
    nearest.click();
  };

  return (
    <div
      style={{ left: sidebarOffset, right: 0 }}
      className={cn(
        "pointer-events-none fixed bottom-4 z-[85] flex justify-center transition-[left]",
        CHROME_TRANSITION,
      )}
    >
      <div
        ref={dockRef}
        role="toolbar"
        aria-label={t("sidebar.archiveList")}
        className="pointer-events-auto relative h-12 w-max animate-[archiveDockIn_0.3s_cubic-bezier(0.32,0.72,0,1)] shrink-0"
      >
        <div
          ref={surfaceRef}
          style={{ ...DOCK_SURFACE, height: ROW_HEIGHT }}
          className="absolute inset-x-0 bottom-0 overflow-hidden text-fg"
        >
          {/* Divider inside the single surface, aligned with the row's 8px inset. */}
          <div
            aria-hidden="true"
            style={{ bottom: ROW_HEIGHT, transitionTimingFunction: EASE_CHROME_CSS }}
            className={cn(
              "absolute right-2 left-2 h-px bg-line transition-opacity duration-200",
              openPanel ? "opacity-100" : "opacity-0",
            )}
          />

          {/* Filter layer lives inside the surface outline and reveals after it expands. */}
          <div
            id="archive-dock-filter-panel"
            aria-hidden={openPanel !== "filter"}
            inert={openPanel !== "filter"}
            style={{ bottom: ROW_HEIGHT + 1, height: FILTER_PANEL_HEIGHT }}
            className={cn(
              "absolute right-0 left-0 transition-opacity ease-[cubic-bezier(0.32,0.72,0,1)]",
              openPanel === "filter"
                ? "opacity-100 delay-[50ms] duration-200"
                : "pointer-events-none opacity-0 delay-0 duration-150",
            )}
          >
            <ArchiveSearchFilter
              archiveDifficulty={archiveDifficulty}
              onArchiveDifficultyChange={onArchiveDifficultyChange}
              visibility={visibility}
              onVisibilityChange={onVisibilityChange}
              activeFilterCount={activeFilterCount}
              onClearFilters={onClearFilters}
              onClose={() => {
                setOpenPanel(null);
                filterTriggerRef.current?.focus({ preventScroll: true });
              }}
            />
          </div>

          {/* Sort layer shares the exact same surface, crossfading in place. */}
          <div
            id="archive-dock-sort-panel"
            role="menu"
            aria-label={t("archiveSearch.sortBy")}
            aria-hidden={openPanel !== "sort"}
            inert={openPanel !== "sort"}
            style={{ bottom: ROW_HEIGHT + 1, height: SORT_PANEL_HEIGHT }}
            onKeyDown={(event) => {
              const current = sortItemRefs.current.findIndex((el) => el === document.activeElement);
              if (event.key === "ArrowDown") {
                event.preventDefault();
                focusSortItem(current < 0 ? 0 : current + 1);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                focusSortItem(current < 0 ? 0 : current - 1);
              }
            }}
            className={cn(
              "absolute right-0 left-0 flex flex-col gap-1 p-2 transition-opacity ease-[cubic-bezier(0.32,0.72,0,1)]",
              openPanel === "sort"
                ? "opacity-100 delay-[50ms] duration-200"
                : "pointer-events-none opacity-0 delay-0 duration-150",
            )}
          >
            {(
              [
                ["recent", t("archiveSearch.sortRecent"), "clock"],
                ["name", t("archiveSearch.sortName"), "text"],
                ["level", t("archiveSearch.sortLevel"), "layers"],
              ] as const
            ).map(([value, label, icon], index) => {
              const selected = sortBy === value;
              return (
                <button
                  key={value}
                  ref={(el) => {
                    sortItemRefs.current[index] = el;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  tabIndex={openPanel === "sort" ? 0 : -1}
                  onClick={() => {
                    onSortChange(value);
                    setOpenPanel(null);
                    sortTriggerRef.current?.focus({ preventScroll: true });
                  }}
                  className={cn(
                    "flex h-8 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[12.5px] transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
                    selected ? "bg-primary/[0.09] text-fg" : "text-fg-secondary hover:bg-fg/[0.05] hover:text-fg",
                  )}
                >
                  <DockGlyph
                    kind={icon}
                    className={cn("h-4 w-4 shrink-0", selected ? "text-primary" : "text-fg-tertiary")}
                  />
                  <span className={cn("flex-1", selected && "font-medium text-fg")}>{label}</span>
                  {selected && (
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-3.5 w-3.5 shrink-0 text-primary"
                      aria-hidden="true"
                    >
                      <path d="m5.5 12.5 4 4 9-9" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Persistent bottom toolbar row — in flow so the dock hugs its content. */}
        <div
          aria-hidden={multiSelect}
          inert={multiSelect}
          onClickCapture={handleToolbarGapClick}
          style={{ transitionTimingFunction: EASE_CHROME_CSS }}
          className={cn(
            "relative flex h-12 w-max cursor-pointer items-center justify-center gap-1 px-2 transition-[opacity,translate] duration-200",
            multiSelect ? "pointer-events-none -translate-y-1 opacity-0" : "translate-y-0 opacity-100",
          )}
        >
              <div className="flex shrink-0 items-center gap-1">
                <button
                  ref={filterTriggerRef}
                  type="button"
                  aria-label={t("archiveSearch.filter")}
                  aria-expanded={openPanel === "filter"}
                  aria-controls="archive-dock-filter-panel"
                  title={t("archiveSearch.filter")}
                  onClick={() => setOpenPanel((panel) => (panel === "filter" ? null : "filter"))}
                  className={cn(
                    "relative flex h-8 shrink-0 items-center justify-center gap-2 rounded-[10px] px-3 text-[12px] font-medium whitespace-nowrap transition-[background-color,color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.97]",
                    openPanel === "filter" || activeFilterCount > 0
                      ? "bg-primary/[0.12] text-primary"
                      : "text-fg-secondary hover:bg-fg/[0.06] hover:text-fg",
                  )}
                >
                  <DockGlyph kind="filter" className="h-4 w-4 shrink-0" />
                  <span>{t("archiveSearch.filter")}</span>
                  {activeFilterCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-none font-semibold text-white ring-2 ring-elevated">
                      {activeFilterCount}
                    </span>
                  )}
                </button>

                <button
                  ref={sortTriggerRef}
                  type="button"
                  aria-label={t("archiveSearch.sortBy")}
                  aria-expanded={openPanel === "sort"}
                  aria-controls="archive-dock-sort-panel"
                  title={`${t("archiveSearch.sortBy")}: ${sortFullLabel}`}
                  onClick={() => setOpenPanel((panel) => (panel === "sort" ? null : "sort"))}
                  onKeyDown={(event) => {
                    if (openPanel === "sort" && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
                      event.preventDefault();
                      focusSortItem(event.key === "ArrowDown" ? 0 : 2);
                    }
                  }}
                  className={cn(
                    "flex h-8 shrink-0 items-center justify-center gap-2 rounded-[10px] px-3 text-[12px] font-medium whitespace-nowrap transition-[background-color,color] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
                    openPanel === "sort"
                      ? "bg-primary/[0.12] text-primary"
                      : sortBy !== "recent"
                        ? "text-primary hover:bg-primary/[0.08]"
                        : "text-fg-secondary hover:bg-fg/[0.06] hover:text-fg",
                  )}
                >
                  <DockGlyph kind="sort" className="h-4 w-4 shrink-0" />
                  <span>{sortLabel}</span>
                </button>
              </div>

              <div className="flex h-8 shrink-0 items-center gap-1 rounded-[10px] bg-fg/[0.05] p-1">
                {(
                  [
                    ["comfortable", "archiveSearch.comfortableGrid"],
                    ["compact", "archiveSearch.compactGrid"],
                  ] as const
                ).map(([density, labelKey]) => (
                  <button
                    key={density}
                    type="button"
                    aria-label={t(labelKey)}
                    title={t(labelKey)}
                    aria-pressed={gridDensity === density}
                    onClick={() => onGridDensityChange(density)}
                    className={cn(
                      "flex h-6 w-8 items-center justify-center rounded-[8px] transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
                      gridDensity === density
                        ? "bg-elevated text-fg shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
                        : "text-fg-tertiary hover:text-fg",
                    )}
                  >
                    <DockGlyph
                      kind={density === "comfortable" ? "grid-comfortable" : "grid-compact"}
                      className="h-4 w-4"
                    />
                  </button>
                ))}
              </div>

              <div className="ml-1 flex shrink-0 items-center gap-1">
                <DockIconButton
                  glyph="refresh"
                  label={t("floatingButton.refreshList")}
                  spinning={refreshing}
                  onClick={() => {
                    setOpenPanel(null);
                    onRefresh();
                  }}
                />
                <DockIconButton
                  glyph="folder"
                  label={t("floatingButton.openFolder")}
                  onClick={() => {
                    setOpenPanel(null);
                    onOpenFolder();
                  }}
                />
                <DockIconButton
                  glyph="select"
                  label={t("archiveSearch.multiSelect.select")}
                  onClick={() => {
                    setOpenPanel(null);
                    onToggleMultiSelect();
                  }}
                />
              </div>
            </div>

            {/* Multi-select mode — morphs in place, supports batch visibility and delete. */}
            <div
              aria-hidden={!multiSelect}
              inert={!multiSelect}
              style={{ transitionTimingFunction: EASE_CHROME_CSS }}
              className={cn(
                "absolute inset-y-0 right-2 left-2 flex items-center justify-between gap-2 transition-[opacity,translate] duration-200",
                multiSelect ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-1 opacity-0",
              )}
            >
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={onExitMultiSelect}
                  title={t("common.cancel")}
                  aria-label={t("common.cancel")}
                  className="flex h-8 w-8 items-center justify-center rounded-[10px] text-fg-secondary transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06] hover:text-fg"
                >
                  <DockGlyph kind="close" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onToggleSelectAll}
                  className="h-8 rounded-[10px] px-2 text-[12px] font-medium whitespace-nowrap text-fg transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06]"
                >
                  {isAllSelected
                    ? t("archiveSearch.multiSelect.deselectAll")
                    : t("archiveSearch.multiSelect.selectAll")}
                </button>
                <span className="px-2 text-[11.5px] whitespace-nowrap tabular-nums text-fg-tertiary">
                  {t("archiveSearch.selectedCompact", { count: selectedCount })}
                </span>
              </div>

              <span aria-hidden="true" className="h-4 w-px shrink-0 bg-line" />

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={selectedCount === 0 || batchOperating}
                  aria-label={t(batchTargetVisible ? "archiveSearch.show" : "archiveSearch.hide")}
                  title={t(batchTargetVisible ? "archiveSearch.show" : "archiveSearch.hide")}
                  onClick={onBatchVisibility}
                  className="inline-flex h-8 items-center gap-2 rounded-[10px] bg-fg/[0.07] px-2 text-[12px] font-medium text-fg transition-[background-color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.12] active:scale-[0.98] disabled:opacity-40"
                >
                  <DockGlyph kind={batchTargetVisible ? "eye" : "eye-off"} className="h-4 w-4 text-fg-secondary" />
                  {t(batchTargetVisible ? "archiveSearch.show" : "archiveSearch.hide")}
                </button>
                <button
                  type="button"
                  disabled={selectedCount === 0 || batchOperating}
                  onClick={() => {
                    setOpenPanel(null);
                    onBatchDelete();
                  }}
                  className="inline-flex h-8 items-center gap-2 rounded-[10px] bg-danger px-2 text-[12px] font-medium text-white transition-[filter,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:brightness-95 active:scale-[0.98] disabled:opacity-35"
                >
                  <DockGlyph kind="trash" className="h-3.5 w-3.5" />
                  {t("common.delete")}
                </button>
              </div>
            </div>
      </div>
    </div>
  );
}
