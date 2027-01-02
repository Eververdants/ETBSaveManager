import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { useI18n } from "@/i18n/loader";
import {
  AlignLeft,
  ArrowUpDown,
  Check,
  CircleCheck,
  Clock,
  Eye,
  EyeOff,
  Folder,
  Grid3x3,
  Layers,
  LayoutGrid,
  RefreshCw,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { Icon } from "@/components/ui/Icon";
import { useAppStore } from "@/stores/appStore";
import { CHROME_DURATION_MS, CHROME_TRANSITION, DOCK_LAYOUT, SIDEBAR_LAYOUT } from "@/components/layout/chromeLayout";
import { publishDockWidth } from "@/components/layout/dockGeometry";
import { easeChrome } from "@/utils/ui/motion";
import { cn } from "@/utils/ui/format";

export type ArchiveSortMode = "recent" | "name" | "level";
export type ArchiveGridDensity = "comfortable" | "compact";

type PanelKind = "sort";
type DockGlyphKind =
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

const DOCK_GLYPHS: Record<DockGlyphKind, LucideIcon> = {
  sort: ArrowUpDown,
  refresh: RefreshCw,
  folder: Folder,
  select: CircleCheck,
  trash: Trash2,
  eye: Eye,
  "eye-off": EyeOff,
  clock: Clock,
  text: AlignLeft,
  layers: Layers,
  "grid-comfortable": LayoutGrid,
  "grid-compact": Grid3x3,
  close: X,
};

function DockGlyph({ kind, className }: { kind: DockGlyphKind; className?: string }) {
  return <Icon icon={DOCK_GLYPHS[kind]} strokeWidth={1.85} className={className} />;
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
      className="flex h-8 w-8 items-center justify-center rounded-control text-fg-secondary transition-[background-color,color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06] hover:text-fg active:scale-95"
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
  if (panel === "sort") return ROW_HEIGHT + 3 + SORT_PANEL_HEIGHT;
  return ROW_HEIGHT;
}

export interface FloatingActionButtonProps {
  sortBy: ArchiveSortMode;
  onSortChange: (value: ArchiveSortMode) => void;
  gridDensity: ArchiveGridDensity;
  onGridDensityChange: (value: ArchiveGridDensity) => void;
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
 * as separate popovers. Difficulty/visibility filtering lives in TitleBarSearch
 * so list search/filter is not duplicated in two places.
 */
export default function FloatingActionButton({
  sortBy,
  onSortChange,
  gridDensity,
  onGridDensityChange,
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
  const multiRowRef = useRef<HTMLDivElement>(null);
  const widthRafRef = useRef<number | null>(null);
  const widthAnimatingRef = useRef(false);
  const restingRowRef = useRef<HTMLDivElement>(null);
  const tweenApiRef = useRef<{ retarget: (height: number, duration: number) => void } | null>(null);
  const sortTriggerRef = useRef<HTMLButtonElement>(null);
  const sortItemRefs = useRef<Array<HTMLButtonElement | null>>([null, null, null]);
  const [openPanel, setOpenPanel] = useState<PanelKind | null>(null);

  const sidebarVisible = useAppStore((s) => s.sidebarVisible);
  const sidebarPinned = useAppStore((s) => s.sidebarPinned);
  const sidebarOffset = sidebarVisible ? (sidebarPinned ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed) : 0;

  // Publish the dock's measured width so the titlebar capsule can match it exactly.
  // Placement is not published: the search derives the centre from the sidebar offset
  // and animates it on the same curve, which keeps both welded mid-glide.
  useLayoutEffect(() => {
    const el = dockRef.current;
    if (!el) return;
    // Layout width only: the entrance keyframes scale the dock, so a rect read taken
    // while they run reports the scaled box — and ResizeObserver never reports it again.
    // The resting row owns the published width: in multi-select the dock widens to fit the
    // batch bar, but the search capsule must keep matching the everyday footprint.
    const resting = () => restingRowRef.current?.offsetWidth ?? el.offsetWidth;
    const publish = () => publishDockWidth(resting());
    publish();
    const observer = new ResizeObserver(() => publishDockWidth(resting()));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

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

  // The surface is sized to the row on screen, never to whichever row happens to sit in flow:
  // both rows are centred on it, so a panel change moves the outline along X only and the
  // incoming content never drifts sideways while it fades in.
  useLayoutEffect(() => {
    const el = dockRef.current;
    const row = multiSelect ? multiRowRef.current : restingRowRef.current;
    if (!el || !row) return;
    const to = row.offsetWidth;
    if (to <= 0) return;
    const from = Number.parseFloat(window.getComputedStyle(el).width) || to;
    const settle = () => {
      el.style.width = `${to}px`;
      widthAnimatingRef.current = false;
    };
    if (Math.abs(from - to) < 0.5 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      settle();
      return;
    }
    if (widthRafRef.current !== null) cancelAnimationFrame(widthRafRef.current);
    widthAnimatingRef.current = true;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / CHROME_DURATION_MS);
      el.style.width = `${from + (to - from) * easeChrome(progress)}px`;
      if (progress < 1) {
        widthRafRef.current = requestAnimationFrame(step);
      } else {
        widthRafRef.current = null;
        settle();
      }
    };
    widthRafRef.current = requestAnimationFrame(step);
    return () => {
      if (widthRafRef.current !== null) cancelAnimationFrame(widthRafRef.current);
      widthRafRef.current = null;
      widthAnimatingRef.current = false;
    };
  }, [multiSelect]);

  // Text length changes inside the active row (selection count, locale, sort label) resize the
  // surface straight away; the mode switch is handled by the tween above.
  useEffect(() => {
    const row = multiSelect ? multiRowRef.current : restingRowRef.current;
    if (!row) return;
    const observer = new ResizeObserver(() => {
      const el = dockRef.current;
      if (!el || widthAnimatingRef.current || row.offsetWidth <= 0) return;
      el.style.width = `${row.offsetWidth}px`;
    });
    observer.observe(row);
    return () => observer.disconnect();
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
      setOpenPanel(null);
      sortTriggerRef.current?.focus({ preventScroll: true });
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
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button")).filter(
      (button) => !button.disabled,
    );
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
        className="pointer-events-auto relative h-12 w-max shrink-0 animate-[archiveDockIn_0.3s_cubic-bezier(0.32,0.72,0,1)]"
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
                    "flex h-8 w-full items-center gap-2 rounded-control px-2 text-left text-[12.5px] transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
                    selected ? "bg-primary/[0.09] text-fg" : "text-fg-secondary hover:bg-fg/[0.05] hover:text-fg",
                  )}
                >
                  <DockGlyph
                    kind={icon}
                    className={cn("h-4 w-4 shrink-0", selected ? "text-primary" : "text-fg-tertiary")}
                  />
                  <span className={cn("flex-1", selected && "font-medium text-fg")}>{label}</span>
                  {selected && <Icon icon={Check} className="h-3.5 w-3.5 text-primary" strokeWidth={2} />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Both rows ride a vertical track clipped by the surface: the batch bar rises into
         * place, the resting row drops back in from above. They are centred on the surface,
         * so the width change that comes with the swap never drags the content sideways. */}
        <div className="absolute inset-0 overflow-hidden">
          {/* Persistent bottom toolbar row. */}
          <div
            ref={restingRowRef}
            aria-hidden={multiSelect}
            inert={multiSelect}
            onClickCapture={handleToolbarGapClick}
            style={{ transitionTimingFunction: EASE_CHROME_CSS }}
            className={cn(
              "absolute top-0 left-1/2 flex h-12 w-max -translate-x-1/2 cursor-pointer items-center justify-center gap-1 px-2 transition-[opacity,translate] duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
              multiSelect ? "pointer-events-none -translate-y-full opacity-0" : "translate-y-0 opacity-100",
            )}
          >
            <div className="flex shrink-0 items-center gap-1">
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
                  "flex h-8 shrink-0 items-center justify-center gap-2 rounded-control px-3 text-[12px] font-medium whitespace-nowrap transition-[background-color,color] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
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

            <div className="relative flex h-8 shrink-0 items-center gap-1 rounded-group bg-fg/[0.05] p-1">
              {/* Single sliding thumb: the selection travels between slots instead of
               * each option fading its own background in and out. */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1 bottom-1 left-1 w-8 rounded-control bg-elevated shadow-[0_1px_3px_rgba(0,0,0,0.12)] transition-transform duration-[240ms] motion-reduce:transition-none"
                style={{
                  transitionTimingFunction: EASE_CHROME_CSS,
                  transform: `translate3d(${gridDensity === "compact" ? 36 : 0}px, 0, 0)`,
                }}
              />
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
                    "relative z-10 flex h-6 w-8 items-center justify-center rounded-control transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
                    gridDensity === density ? "text-fg" : "text-fg-tertiary hover:text-fg",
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

          {/* Multi-select mode — rises from below the surface into place. */}
          <div
            ref={multiRowRef}
            aria-hidden={!multiSelect}
            inert={!multiSelect}
            style={{ transitionTimingFunction: EASE_CHROME_CSS }}
            className={cn(
              "absolute top-0 left-1/2 flex h-12 w-max -translate-x-1/2 items-center gap-2 px-2 transition-[opacity,translate] duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
              multiSelect ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-full opacity-0",
            )}
          >
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onExitMultiSelect}
                title={t("common.cancel")}
                aria-label={t("common.cancel")}
                className="flex h-8 w-8 items-center justify-center rounded-control text-fg-secondary transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06] hover:text-fg"
              >
                <DockGlyph kind="close" className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onToggleSelectAll}
                className="h-8 rounded-control px-2 text-[12px] font-medium whitespace-nowrap text-fg transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06]"
              >
                {isAllSelected ? t("archiveSearch.multiSelect.deselectAll") : t("archiveSearch.multiSelect.selectAll")}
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
                className="inline-flex h-8 items-center gap-2 rounded-control bg-fg/[0.07] px-2 text-[12px] font-medium text-fg transition-[background-color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.12] active:scale-[0.98] disabled:opacity-40"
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
                className="inline-flex h-8 items-center gap-2 rounded-control bg-danger px-2 text-[12px] font-medium text-white transition-[background-color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-danger-hover active:scale-[0.98] disabled:opacity-35"
              >
                <DockGlyph kind="trash" className="h-3.5 w-3.5" />
                {t("common.delete")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
