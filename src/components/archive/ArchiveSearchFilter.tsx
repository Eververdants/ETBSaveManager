import type { CSSProperties } from "react";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/lib/utils";

const DIFFICULTIES = ["", "easy", "normal", "hard", "nightmare"] as const;
const VISIBILITIES = [
  { value: "", key: "archiveSearch.all" },
  { value: "visible", key: "archiveSearch.visible" },
  { value: "hidden", key: "archiveSearch.hidden" },
] as const;

const POPOVER_SURFACE: CSSProperties = {
  backgroundColor: "var(--bg-elevated)",
  border: "1px solid rgba(128, 122, 112, 0.22)",
  boxShadow: "0 16px 40px -14px rgba(0, 0, 0, 0.24), 0 2px 8px rgba(0, 0, 0, 0.04)",
};

export interface ArchiveSearchFilterProps {
  open: boolean;
  archiveDifficulty: string;
  onArchiveDifficultyChange: (value: string) => void;
  visibility: string;
  onVisibilityChange: (value: string) => void;
  activeFilterCount: number;
  onClearFilters: () => void;
  onClose: () => void;
}

/**
 * Facet popover anchored above the archive Dock.
 * Selection applies immediately; outside click / Escape dismisses it.
 */
export default function ArchiveSearchFilter({
  open,
  archiveDifficulty,
  onArchiveDifficultyChange,
  visibility,
  onVisibilityChange,
  activeFilterCount,
  onClearFilters,
  onClose,
}: ArchiveSearchFilterProps) {
  const { t } = useI18n();

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label={t("archiveSearch.filter")}
      style={POPOVER_SURFACE}
      className="absolute bottom-[calc(100%+12px)] left-0 z-[160] w-[288px] origin-bottom animate-[archivePopoverAboveIn_0.2s_cubic-bezier(0.32,0.72,0,1)] rounded-[16px] p-3 text-fg"
    >
      <div className="mb-3 flex h-6 items-center justify-between pl-0.5">
        <span className="text-[12.5px] font-semibold tracking-[-0.01em] text-fg">{t("archiveSearch.filter")}</span>
        <div className="flex items-center gap-1.5">
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onClearFilters}
              className="rounded-[10px] px-2 py-1 text-[11.5px] font-medium text-primary transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary/[0.08]"
            >
              {t("archiveSearch.clearFilters")}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            title={t("common.close")}
            className="flex h-6 w-6 items-center justify-center rounded-[8px] text-fg-tertiary transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06] hover:text-fg"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              className="h-3.5 w-3.5"
              aria-hidden="true"
            >
              <path d="m7 7 10 10M17 7 7 17" />
            </svg>
          </button>
        </div>
      </div>

      <div className="mb-2 px-0.5 text-[11px] font-medium text-fg-tertiary">{t("archiveSearch.difficulty")}</div>
      <div className="flex flex-wrap gap-1.5">
        {DIFFICULTIES.map((value) => {
          const selected = archiveDifficulty === value;
          const label = value ? t(`createArchive.difficultyLevels.${value}`) : t("archiveSearch.all");
          return (
            <button
              key={value || "all"}
              type="button"
              aria-pressed={selected}
              onClick={() => onArchiveDifficultyChange(value)}
              className={cn(
                "h-8 rounded-[10px] px-2.5 text-[12px] font-medium transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
                selected
                  ? "bg-primary/[0.12] text-primary ring-1 ring-primary/20"
                  : "bg-fg/[0.045] text-fg-secondary hover:bg-fg/[0.08] hover:text-fg",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="mt-4 mb-2 px-0.5 text-[11px] font-medium text-fg-tertiary">{t("archiveSearch.status")}</div>
      <div className="grid grid-cols-3 rounded-[10px] bg-fg/[0.05] p-0.5">
        {VISIBILITIES.map((item) => {
          const selected = visibility === item.value;
          return (
            <button
              key={item.value || "all"}
              type="button"
              aria-pressed={selected}
              onClick={() => onVisibilityChange(item.value)}
              className={cn(
                "h-7 rounded-[8px] text-[12px] font-medium transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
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
  );
}
