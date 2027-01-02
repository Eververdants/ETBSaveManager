import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import {
  ArrowUpDown,
  Check,
  CircleCheck,
  Clock,
  Database,
  Grid3x3,
  LayoutGrid,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Text,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useAppStore } from "@/stores/appStore";
import Icon from "@/components/ui/Icon";
import { CHROME_DURATION_MS, CHROME_TRANSITION, DOCK_LAYOUT, SIDEBAR_LAYOUT } from "@/components/layout/chromeLayout";
import { publishDockWidth } from "@/components/layout/dockGeometry";
import { easeChrome } from "@/utils/ui/motion";
import type { TrashGridDensity, TrashSortMode } from "@/utils/archive/trash";
import { cn } from "@/utils/ui/format";

const EASE_CHROME_CSS = "cubic-bezier(0.32,0.72,0,1)";
const ROW_HEIGHT = DOCK_LAYOUT.rowHeight;
const SORT_OPTIONS = [
  { value: "recent", icon: Clock, labelKey: "archiveSearch.sortRecent" },
  { value: "name", icon: Text, labelKey: "archiveSearch.sortName" },
  { value: "size", icon: Database, labelKey: "trash.sortSize" },
] as const satisfies ReadonlyArray<{ value: TrashSortMode; icon: LucideIcon; labelKey: string }>;

interface TrashDockProps {
  sortBy: TrashSortMode;
  onSortChange: (value: TrashSortMode) => void;
  density: TrashGridDensity;
  onDensityChange: (value: TrashGridDensity) => void;
  multiSelect: boolean;
  onEnterMultiSelect: () => void;
  onExitMultiSelect: () => void;
  isAllSelected: boolean;
  selectedCount: number;
  visibleCount: number;
  totalCount: number;
  onToggleSelectAll: () => void;
  onRestoreSelected: () => void;
  onDeleteSelected: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  onEmptyTrash: () => void;
  busy: boolean;
  progress: { current: number; total: number } | null;
}

function ToolIconButton({
  icon,
  label,
  onClick,
  disabled = false,
  spinning = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  spinning?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-secondary transition-[background-color,color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06] hover:text-fg active:scale-95 disabled:opacity-40"
    >
      <Icon icon={icon} spin={spinning} className="h-4 w-4" />
    </button>
  );
}

export default function TrashDock({
  sortBy,
  onSortChange,
  density,
  onDensityChange,
  multiSelect,
  onEnterMultiSelect,
  onExitMultiSelect,
  isAllSelected,
  selectedCount,
  visibleCount,
  totalCount,
  onToggleSelectAll,
  onRestoreSelected,
  onDeleteSelected,
  onRefresh,
  refreshing,
  onEmptyTrash,
  busy,
  progress,
}: TrashDockProps) {
  const { t } = useI18n();
  const [sortOpen, setSortOpen] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const restingRowRef = useRef<HTMLDivElement>(null);
  const multiRowRef = useRef<HTMLDivElement>(null);
  const busyRowRef = useRef<HTMLDivElement>(null);
  const sortTriggerRef = useRef<HTMLButtonElement>(null);
  const sortItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const widthRafRef = useRef<number | null>(null);
  const widthAnimatingRef = useRef(false);

  const sidebarVisible = useAppStore((s) => s.sidebarVisible);
  const sidebarPinned = useAppStore((s) => s.sidebarPinned);
  const sidebarOffset = sidebarVisible ? (sidebarPinned ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed) : 0;
  const mode = busy ? "busy" : multiSelect ? "multi" : "rest";
  const modeRef = useRef(mode);

  useLayoutEffect(() => {
    const publish = () => {
      const width = restingRowRef.current?.offsetWidth;
      if (width) publishDockWidth(width);
    };
    publish();
    const observer = new ResizeObserver(publish);
    if (restingRowRef.current) observer.observe(restingRowRef.current);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    modeRef.current = mode;
    const dock = dockRef.current;
    const row = mode === "busy" ? busyRowRef.current : mode === "multi" ? multiRowRef.current : restingRowRef.current;
    if (!dock || !row) return;
    const to = row.offsetWidth;
    if (to <= 0) return;
    const from = Number.parseFloat(window.getComputedStyle(dock).width) || to;
    const settle = () => {
      dock.style.width = `${to}px`;
      widthAnimatingRef.current = false;
    };
    if (Math.abs(from - to) < 0.5 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (widthRafRef.current !== null) cancelAnimationFrame(widthRafRef.current);
      widthRafRef.current = null;
      settle();
      return;
    }
    if (widthRafRef.current !== null) cancelAnimationFrame(widthRafRef.current);
    widthAnimatingRef.current = true;
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / CHROME_DURATION_MS);
      dock.style.width = `${from + (to - from) * easeChrome(p)}px`;
      if (p < 1) widthRafRef.current = requestAnimationFrame(step);
      else {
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
  }, [mode]);

  useEffect(() => {
    const observer = new ResizeObserver(() => {
      const dock = dockRef.current;
      const currentMode = modeRef.current;
      const row =
        currentMode === "busy"
          ? busyRowRef.current
          : currentMode === "multi"
            ? multiRowRef.current
            : restingRowRef.current;
      if (dock && row && !widthAnimatingRef.current && row.offsetWidth > 0) {
        dock.style.width = `${row.offsetWidth}px`;
      }
    });
    for (const row of [restingRowRef.current, multiRowRef.current, busyRowRef.current]) {
      if (row) observer.observe(row);
    }
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (multiSelect || busy) setSortOpen(false);
  }, [multiSelect, busy]);

  useEffect(() => {
    if (!sortOpen) return;
    const menu = dockRef.current?.querySelector<HTMLElement>("[data-trash-sort-menu]");
    if (menu && !window.matchMedia("(prefers-reduced-motion: reduce)").matches && typeof menu.animate === "function") {
      menu.style.transformOrigin = "bottom left";
      menu.animate(
        [
          { opacity: 0, transform: "scale(0.96) translate3d(0, 4px, 0)" },
          { opacity: 1, transform: "scale(1) translate3d(0, 0, 0)" },
        ],
        { duration: 220, easing: EASE_CHROME_CSS },
      );
    }
    const selectedIndex = Math.max(
      0,
      SORT_OPTIONS.findIndex((option) => option.value === sortBy),
    );
    sortItemRefs.current[selectedIndex]?.focus({ preventScroll: true });

    const onPointerDown = (event: PointerEvent) => {
      if (dockRef.current && !dockRef.current.contains(event.target as Node)) setSortOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setSortOpen(false);
      sortTriggerRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [sortBy, sortOpen]);

  const handleToolbarGapClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button")).filter(
      (button) => !button.disabled,
    );
    if (!buttons.length) return;
    let nearest = buttons[0];
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const button of buttons) {
      const rect = button.getBoundingClientRect();
      const distance = Math.max(rect.left - event.clientX, event.clientX - rect.right, 0);
      if (distance < nearestDistance) {
        nearest = button;
        nearestDistance = distance;
      }
    }
    nearest.focus({ preventScroll: true });
    nearest.click();
  };

  const surfaceStyle: CSSProperties = {
    height: ROW_HEIGHT,
    backgroundColor: "var(--bg-elevated)",
    border: "1px solid rgba(128, 122, 112, 0.22)",
    boxShadow: "0 16px 40px -14px rgba(0, 0, 0, 0.24), 0 2px 8px rgba(0, 0, 0, 0.04)",
  };
  const sortLabel =
    sortBy === "name"
      ? t("archiveSearch.sortName")
      : sortBy === "size"
        ? t("trash.sortSize")
        : t("archiveSearch.sortRecentShort");
  const sortFullLabel = t(
    SORT_OPTIONS.find((option) => option.value === sortBy)?.labelKey ?? "archiveSearch.sortRecent",
  );
  const percent = progress?.total ? Math.round((progress.current / progress.total) * 100) : 0;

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
        aria-label={t("trash.title")}
        className="pointer-events-auto relative h-12 w-max shrink-0 animate-[archiveDockIn_0.3s_cubic-bezier(0.32,0.72,0,1)]"
      >
        <div
          ref={surfaceRef}
          style={surfaceStyle}
          className="absolute inset-x-0 bottom-0 overflow-hidden rounded-surface text-fg"
        >
          <div className="absolute inset-0 overflow-hidden">
            <div
              ref={restingRowRef}
              aria-hidden={mode !== "rest"}
              inert={mode !== "rest"}
              onClickCapture={handleToolbarGapClick}
              style={{ transitionTimingFunction: EASE_CHROME_CSS }}
              className={cn(
                "absolute top-0 left-1/2 flex h-12 w-max -translate-x-1/2 cursor-pointer items-center justify-center gap-1 px-2 transition-[opacity,translate] duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
                mode === "rest" ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-full opacity-0",
              )}
            >
              <button
                ref={sortTriggerRef}
                type="button"
                aria-label={t("archiveSearch.sortBy")}
                aria-expanded={sortOpen}
                aria-haspopup="menu"
                title={`${t("archiveSearch.sortBy")}: ${sortFullLabel}`}
                onClick={() => setSortOpen((open) => !open)}
                onKeyDown={(event) => {
                  if (sortOpen && event.key === "ArrowDown") {
                    event.preventDefault();
                    sortItemRefs.current[0]?.focus({ preventScroll: true });
                  }
                }}
                className={cn(
                  "flex h-8 shrink-0 items-center justify-center gap-2 rounded-control px-2 text-[12px] font-medium whitespace-nowrap transition-colors duration-150",
                  sortOpen || sortBy !== "recent"
                    ? "bg-primary/10 text-primary"
                    : "text-fg-secondary hover:bg-fg/[0.06] hover:text-fg",
                )}
              >
                <Icon icon={ArrowUpDown} className="h-4 w-4" />
                <span>{sortLabel}</span>
              </button>

              <div className="relative flex h-8 shrink-0 items-center gap-1 rounded-group bg-fg/[0.05] p-1">
                <span
                  aria-hidden="true"
                  style={{
                    transform: `translate3d(${density === "compact" ? 36 : 0}px, 0, 0)`,
                    transitionTimingFunction: EASE_CHROME_CSS,
                  }}
                  className="pointer-events-none absolute top-1 bottom-1 left-1 w-8 rounded-control bg-elevated shadow-[0_1px_3px_rgba(0,0,0,0.12)] transition-transform duration-[240ms] motion-reduce:transition-none"
                />
                {(
                  [
                    ["comfortable", "archiveSearch.comfortableGrid"],
                    ["compact", "archiveSearch.compactGrid"],
                  ] as const
                ).map(([value, labelKey]) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={t(labelKey)}
                    title={t(labelKey)}
                    aria-pressed={density === value}
                    onClick={() => onDensityChange(value)}
                    className={cn(
                      "relative z-10 flex h-6 w-8 items-center justify-center rounded-control transition-colors duration-150",
                      density === value ? "text-fg" : "text-fg-tertiary hover:text-fg",
                    )}
                  >
                    <Icon icon={value === "comfortable" ? LayoutGrid : Grid3x3} className="h-4 w-4" />
                  </button>
                ))}
              </div>

              <ToolIconButton
                icon={RefreshCw}
                label={t("trash.refresh")}
                spinning={refreshing}
                disabled={busy || refreshing}
                onClick={onRefresh}
              />
              <ToolIconButton
                icon={CircleCheck}
                label={t("archiveSearch.multiSelect.select")}
                disabled={busy || totalCount === 0}
                onClick={onEnterMultiSelect}
              />

              <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-line" />

              <button
                type="button"
                disabled={busy || totalCount === 0}
                onClick={onEmptyTrash}
                className="inline-flex h-8 shrink-0 items-center gap-2 rounded-control px-2 text-[12px] font-medium whitespace-nowrap text-danger transition-[background-color,scale] duration-150 hover:bg-danger-soft active:scale-[0.98] disabled:opacity-35"
              >
                <Icon icon={Trash2} className="h-4 w-4" />
                {t("trash.emptyTrash")}
              </button>
            </div>

            <div
              ref={multiRowRef}
              aria-hidden={mode !== "multi"}
              inert={mode !== "multi"}
              onClickCapture={handleToolbarGapClick}
              style={{ transitionTimingFunction: EASE_CHROME_CSS }}
              className={cn(
                "absolute top-0 left-1/2 flex h-12 w-max -translate-x-1/2 items-center gap-1 px-2 transition-[opacity,translate] duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
                mode === "multi" ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-full opacity-0",
              )}
            >
              <ToolIconButton icon={X} label={t("archiveSearch.multiSelect.exit")} onClick={onExitMultiSelect} />
              <button
                type="button"
                disabled={visibleCount === 0}
                onClick={onToggleSelectAll}
                className="h-8 shrink-0 rounded-control px-2 text-[12px] font-medium whitespace-nowrap text-fg transition-colors duration-150 hover:bg-fg/[0.06] disabled:opacity-40"
              >
                {isAllSelected ? t("archiveSearch.multiSelect.deselectAll") : t("archiveSearch.multiSelect.selectAll")}
              </button>
              <span className="shrink-0 px-2 text-xs whitespace-nowrap tabular-nums text-fg-tertiary">
                {t("archiveSearch.selectedCompact", { count: selectedCount })}
              </span>

              <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-line" />

              <button
                type="button"
                disabled={selectedCount === 0 || busy}
                onClick={onRestoreSelected}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-control bg-primary/12 px-2 text-xs font-medium whitespace-nowrap text-primary transition-[background-color,scale] duration-150 hover:bg-primary/20 active:scale-[0.98] disabled:opacity-40"
              >
                <Icon icon={RotateCcw} className="h-4 w-4" />
                {t("trash.card.restore")}
              </button>
              <button
                type="button"
                disabled={selectedCount === 0 || busy}
                onClick={onDeleteSelected}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-control bg-danger px-2 text-xs font-medium whitespace-nowrap text-white transition-[background-color,scale] duration-150 hover:bg-danger-hover active:scale-[0.98] disabled:opacity-40"
              >
                <Icon icon={Trash2} className="h-4 w-4" />
                {t("trash.card.delete")}
              </button>
            </div>

            <div
              ref={busyRowRef}
              aria-hidden={mode !== "busy"}
              inert={mode !== "busy"}
              style={{ transitionTimingFunction: EASE_CHROME_CSS }}
              className={cn(
                "absolute top-0 left-1/2 flex h-12 w-max -translate-x-1/2 items-center gap-2 px-2 transition-[opacity,translate] duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
                mode === "busy" ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-full opacity-0",
              )}
            >
              <span className="flex h-8 w-8 items-center justify-center text-primary">
                <Icon icon={LoaderCircle} spin className="h-4 w-4" />
              </span>
              <div className="h-2 w-32 overflow-hidden rounded-pill bg-fg/[0.08]">
                <div
                  style={{ width: `${percent}%` }}
                  className="h-full rounded-pill bg-primary transition-[width] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]"
                />
              </div>
              <span className="shrink-0 px-2 text-xs tabular-nums text-fg-secondary">
                {progress?.current ?? 0} / {progress?.total ?? 0}
              </span>
            </div>
          </div>
        </div>

        {sortOpen && (
          <div
            data-trash-sort-menu=""
            role="menu"
            aria-label={t("archiveSearch.sortBy")}
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              event.preventDefault();
              const current = sortItemRefs.current.findIndex((el) => el === document.activeElement);
              const next =
                (Math.max(0, current) + (event.key === "ArrowDown" ? 1 : -1) + SORT_OPTIONS.length) %
                SORT_OPTIONS.length;
              sortItemRefs.current[next]?.focus({ preventScroll: true });
            }}
            className="absolute bottom-14 left-2 z-10 flex w-48 flex-col gap-1 rounded-surface bg-elevated p-2 shadow-[0_20px_48px_-12px_rgba(0,0,0,0.28),0_4px_12px_rgba(0,0,0,0.08)] ring-1 ring-fg/10"
          >
            {SORT_OPTIONS.map((option, index) => {
              const active = sortBy === option.value;
              return (
                <button
                  key={option.value}
                  ref={(node) => {
                    sortItemRefs.current[index] = node;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    onSortChange(option.value);
                    setSortOpen(false);
                    sortTriggerRef.current?.focus({ preventScroll: true });
                  }}
                  className={cn(
                    "flex h-8 w-full items-center gap-2 rounded-control px-2 text-[12px] transition-colors duration-150",
                    active ? "bg-primary/10 font-medium text-fg" : "text-fg-secondary hover:bg-fg/[0.06] hover:text-fg",
                  )}
                >
                  <Icon icon={option.icon} className={cn("h-4 w-4", active ? "text-primary" : "text-fg-tertiary")} />
                  <span className="flex-1 text-left">{t(option.labelKey)}</span>
                  {active && <Icon icon={Check} className="h-4 w-4 text-primary" strokeWidth={2} />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
