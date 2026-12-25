import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useI18n } from "@/i18n/loader";
import { useAppStore } from "@/stores/appStore";
import { CHROME_TRANSITION, SIDEBAR_LAYOUT } from "@/components/layout/chromeLayout";
import ArchiveSearchFilter from "@/components/archive/ArchiveSearchFilter";
import { cn } from "@/lib/utils";

export type ArchiveSortMode = "recent" | "name" | "level";
export type ArchiveGridDensity = "comfortable" | "compact";

type DockGlyphKind =
  "filter" | "sort" | "refresh" | "folder" | "select" | "trash" | "grid-comfortable" | "grid-compact" | "close";

function DockGlyph({ kind, className }: { kind: DockGlyphKind; className?: string }) {
  let content: ReactNode;
  if (kind === "filter") {
    content = <path d="M4 7h16M7 12h10M10 17h4" />;
  } else if (kind === "sort") {
    content = <path d="M8 5v14m0 0-3-3m3 3 3-3M16 19V5m0 0-3 3m3-3 3 3" />;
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
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {content}
    </svg>
  );
}

function DockTooltip({ label }: { label: string }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-[calc(100%+12px)] left-1/2 z-10 -translate-x-1/2 rounded-[8px] bg-elevated px-2.5 py-1 text-[11px] leading-4 font-medium whitespace-nowrap text-fg opacity-0 shadow-[0_6px_20px_rgba(0,0,0,0.14)] ring-1 ring-fg/10 transition-opacity duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:opacity-100 group-focus-visible:opacity-100"
    >
      {label}
    </span>
  );
}

function DockIconButton({
  label,
  onClick,
  active = false,
  spinning = false,
  badge,
  dot = false,
  glyph,
  tooltip = true,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  spinning?: boolean;
  badge?: number;
  dot?: boolean;
  glyph: DockGlyphKind;
  tooltip?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "group relative flex h-9 w-9 items-center justify-center rounded-[10px] transition-[background-color,color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-95",
        active ? "bg-primary/[0.12] text-primary" : "text-fg-secondary hover:bg-fg/[0.06] hover:text-fg",
      )}
    >
      <DockGlyph kind={glyph} className={cn("h-[17px] w-[17px]", spinning && "animate-spin")} />
      {badge !== undefined && (
        <span className="absolute -top-0.5 -right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-1 text-[9px] leading-none font-semibold text-white ring-2 ring-elevated">
          {badge}
        </span>
      )}
      {dot && <span className="absolute right-1 bottom-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-elevated" />}
      {tooltip && <DockTooltip label={label} />}
    </button>
  );
}

const DOCK_SURFACE: CSSProperties = {
  backgroundColor: "color-mix(in srgb, var(--bg-elevated) 90%, transparent)",
  border: "1px solid rgba(128, 122, 112, 0.22)",
  boxShadow: "0 16px 40px -14px rgba(0, 0, 0, 0.24), 0 2px 8px rgba(0, 0, 0, 0.04)",
};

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
  onToggleMultiSelect: () => void;
  onExitMultiSelect: () => void;
  onToggleSelectAll: () => void;
  onBatchDelete: () => void;
  onRefresh: () => void;
  refreshing?: boolean;
  onOpenFolder: () => void;
}

/**
 * The archive list's single contextual floating Dock.
 * Owns collection arrangement and management — never duplicates global search,
 * sidebar creation or top chrome. In multi-select it morphs in place.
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
  onToggleMultiSelect,
  onExitMultiSelect,
  onToggleSelectAll,
  onBatchDelete,
  onRefresh,
  refreshing = false,
  onOpenFolder,
}: FloatingActionButtonProps) {
  const { t } = useI18n();
  const dockRef = useRef<HTMLDivElement>(null);
  const [openPanel, setOpenPanel] = useState<"filter" | "sort" | null>(null);

  const sidebarVisible = useAppStore((s) => s.sidebarVisible);
  const sidebarPinned = useAppStore((s) => s.sidebarPinned);
  const sidebarOffset = sidebarVisible ? (sidebarPinned ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed) : 0;

  const activeFilterCount = Number(Boolean(archiveDifficulty)) + Number(Boolean(visibility));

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
      event.stopPropagation();
      setOpenPanel(null);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [openPanel]);

  return (
    <div
      style={{ left: sidebarOffset, right: 0 }}
      className={cn(
        "pointer-events-none fixed bottom-5 z-[80] flex justify-center transition-[left]",
        CHROME_TRANSITION,
      )}
    >
      <div
        ref={dockRef}
        role="toolbar"
        aria-label={t("sidebar.archiveList")}
        style={DOCK_SURFACE}
        className="pointer-events-auto relative w-[356px] shrink-0 animate-[archiveDockIn_0.32s_cubic-bezier(0.32,0.72,0,1)] rounded-[16px] p-1.5 backdrop-blur-2xl saturate-150"
      >
        {/* Fixed-geometry two-layer crossfade: the capsule never jumps width. */}
        <div className="grid items-center">
          <div
            aria-hidden={multiSelect}
            inert={multiSelect}
            className={cn(
              "col-start-1 row-start-1 flex items-center justify-between transition-[opacity,translate] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]",
              multiSelect ? "translate-y-1 opacity-0" : "translate-y-0 opacity-100",
            )}
          >
            <div className="flex items-center gap-1">
              <DockIconButton
                glyph="filter"
                label={t("archiveSearch.filter")}
                active={openPanel === "filter" || activeFilterCount > 0}
                badge={activeFilterCount > 0 ? activeFilterCount : undefined}
                tooltip={openPanel === null}
                onClick={() => setOpenPanel((panel) => (panel === "filter" ? null : "filter"))}
              />
              <DockIconButton
                glyph="sort"
                label={t("archiveSearch.sortBy")}
                active={openPanel === "sort"}
                dot={sortBy !== "recent"}
                tooltip={openPanel === null}
                onClick={() => setOpenPanel((panel) => (panel === "sort" ? null : "sort"))}
              />
            </div>

            <span aria-hidden="true" className="h-5 w-px bg-line" />

            <div className="flex items-center rounded-[10px] bg-fg/[0.05] p-0.5">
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
                  aria-pressed={gridDensity === density}
                  onClick={() => onGridDensityChange(density)}
                  className={cn(
                    "group relative flex h-8 w-8 items-center justify-center rounded-[8px] transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
                    gridDensity === density
                      ? "bg-elevated text-fg shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
                      : "text-fg-tertiary hover:text-fg",
                  )}
                >
                  <DockGlyph
                    kind={density === "comfortable" ? "grid-comfortable" : "grid-compact"}
                    className="h-4 w-4"
                  />
                  {openPanel === null && <DockTooltip label={t(labelKey)} />}
                </button>
              ))}
            </div>

            <span aria-hidden="true" className="h-5 w-px bg-line" />

            <div className="flex items-center gap-1">
              <DockIconButton
                glyph="refresh"
                label={t("floatingButton.refreshList")}
                spinning={refreshing}
                tooltip={openPanel === null}
                onClick={() => {
                  setOpenPanel(null);
                  onRefresh();
                }}
              />
              <DockIconButton
                glyph="folder"
                label={t("floatingButton.openFolder")}
                tooltip={openPanel === null}
                onClick={() => {
                  setOpenPanel(null);
                  onOpenFolder();
                }}
              />
              <button
                type="button"
                aria-label={t("archiveSearch.multiSelect.select")}
                onClick={onToggleMultiSelect}
                className="group relative flex h-9 w-9 items-center justify-center rounded-[10px] text-fg-secondary transition-[background-color,color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06] hover:text-fg active:scale-95"
              >
                <DockGlyph kind="select" className="h-[17px] w-[17px]" />
                {openPanel === null && <DockTooltip label={t("archiveSearch.multiSelect.select")} />}
              </button>
            </div>
          </div>

          {/* Contextual selection mode — replaces the normal actions in the same surface. */}
          <div
            aria-hidden={!multiSelect}
            inert={!multiSelect}
            className={cn(
              "col-start-1 row-start-1 flex items-center justify-between gap-2 px-0.5 transition-[opacity,translate] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]",
              multiSelect ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0",
            )}
          >
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={onExitMultiSelect}
                title={t("common.cancel")}
                aria-label={t("common.cancel")}
                className="flex h-9 w-9 items-center justify-center rounded-[10px] text-fg-secondary transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06] hover:text-fg"
              >
                <DockGlyph kind="close" className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onToggleSelectAll}
                className="h-9 rounded-[10px] px-2 text-[12px] font-medium text-fg transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06]"
              >
                {isAllSelected ? t("archiveSearch.multiSelect.deselectAll") : t("archiveSearch.multiSelect.selectAll")}
              </button>
            </div>

            <span className="text-[11.5px] tabular-nums text-fg-tertiary">
              {t("archiveSearch.selectedCompact", { count: selectedCount })}
            </span>

            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={() => {
                setOpenPanel(null);
                onBatchDelete();
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-danger px-3 text-[12px] font-medium text-white transition-[filter,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:brightness-95 active:scale-[0.98] disabled:opacity-35"
            >
              <DockGlyph kind="trash" className="h-3.5 w-3.5" />
              {t("common.delete")}
            </button>
          </div>
        </div>

        <ArchiveSearchFilter
          open={openPanel === "filter" && !multiSelect}
          archiveDifficulty={archiveDifficulty}
          onArchiveDifficultyChange={onArchiveDifficultyChange}
          visibility={visibility}
          onVisibilityChange={onVisibilityChange}
          activeFilterCount={activeFilterCount}
          onClearFilters={onClearFilters}
          onClose={() => setOpenPanel(null)}
        />

        {openPanel === "sort" && !multiSelect && (
          <div
            role="menu"
            style={{ ...DOCK_SURFACE, backgroundColor: "var(--bg-elevated)" }}
            className="absolute bottom-[calc(100%+12px)] left-[52px] z-[160] w-40 origin-bottom animate-[archivePopoverAboveIn_0.2s_cubic-bezier(0.32,0.72,0,1)] rounded-[16px] p-1.5"
          >
            {(
              [
                ["recent", t("archiveSearch.sortRecent")],
                ["name", t("archiveSearch.sortName")],
                ["level", t("archiveSearch.sortLevel")],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={sortBy === value}
                onClick={() => {
                  onSortChange(value);
                  setOpenPanel(null);
                }}
                className="flex h-8 w-full items-center justify-between rounded-[10px] px-2.5 text-left text-[12.5px] transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary/[0.08]"
              >
                <span className={sortBy === value ? "font-medium text-fg" : "text-fg-secondary"}>{label}</span>
                {sortBy === value && (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-3.5 w-3.5 text-primary"
                    aria-hidden="true"
                  >
                    <path d="m5.5 12.5 4 4 9-9" />
                  </svg>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
