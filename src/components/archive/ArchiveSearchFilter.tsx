import { useI18n } from "@/i18n/loader";
import { cn } from "@/lib/utils";

export const FILTER_PANEL_HEIGHT = 164;

const DIFFICULTIES = ["", "easy", "normal", "hard", "nightmare"] as const;
const VISIBILITIES = [
  { value: "", key: "archiveSearch.all" },
  { value: "visible", key: "archiveSearch.visible" },
  { value: "hidden", key: "archiveSearch.hidden" },
] as const;

export interface ArchiveSearchFilterProps {
  archiveDifficulty: string;
  onArchiveDifficultyChange: (value: string) => void;
  visibility: string;
  onVisibilityChange: (value: string) => void;
  activeFilterCount: number;
  onClearFilters: () => void;
  onClose: () => void;
}

/**
 * Filter content hosted inside the Dock's single morphing surface.
 * Uses the same segmented-control grammar as the Dock's density switch.
 */
export default function ArchiveSearchFilter({
  archiveDifficulty,
  onArchiveDifficultyChange,
  visibility,
  onVisibilityChange,
  activeFilterCount,
  onClearFilters,
  onClose,
}: ArchiveSearchFilterProps) {
  const { t } = useI18n();

  return (
    <div style={{ height: FILTER_PANEL_HEIGHT }} className="px-3 pt-3 pb-3 text-fg">
      <div className="flex h-6 items-center justify-between px-0.5">
        <span className="text-[11px] font-medium text-fg-tertiary">{t("archiveSearch.difficulty")}</span>
        <div className="flex items-center gap-1">
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onClearFilters}
              className="h-6 rounded-[8px] px-1.5 text-[11px] font-medium text-primary transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary/[0.08]"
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

      <div
        className="mt-2 grid h-9 grid-cols-5 gap-0.5 rounded-[10px] bg-fg/[0.05] p-[2px]"
        role="group"
        aria-label={t("archiveSearch.difficulty")}
      >
        {DIFFICULTIES.map((value) => {
          const selected = archiveDifficulty === value;
          return (
            <button
              key={value || "all"}
              type="button"
              aria-pressed={selected}
              onClick={() => onArchiveDifficultyChange(value)}
              className={cn(
                "h-8 rounded-[8px] px-0.5 text-[12px] font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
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

      <div className="mt-3 flex h-4 items-center px-0.5 text-[11px] leading-4 font-medium text-fg-tertiary">
        {t("archiveSearch.status")}
      </div>
      <div
        className="mt-2 grid h-9 grid-cols-3 gap-0.5 rounded-[10px] bg-fg/[0.05] p-[2px]"
        role="group"
        aria-label={t("archiveSearch.status")}
      >
        {VISIBILITIES.map((item) => {
          const selected = visibility === item.value;
          return (
            <button
              key={item.value || "all"}
              type="button"
              aria-pressed={selected}
              onClick={() => onVisibilityChange(item.value)}
              className={cn(
                "h-8 rounded-[8px] text-[12px] font-medium transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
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
