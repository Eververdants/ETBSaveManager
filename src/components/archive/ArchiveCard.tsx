import { memo } from "react";
import type { ArchiveData } from "@/types";
import { useI18n } from "@/i18n/loader";
import { getLevelImage } from "@/utils/levelUtils";
import { cn, formatDate } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

export interface ArchiveCardProps {
  archive: ArchiveData;
  selected?: boolean;
  multiSelectMode?: boolean;
  searchQuery?: string;
  onToggleVisibility: (archive: ArchiveData) => void;
  onEdit: (archive: ArchiveData) => void;
  onDelete: (archive: ArchiveData) => void;
  onToggleSelect: (id: number) => void;
}

const DIFFICULTY_TONE: Record<string, string> = {
  easy: "bg-ok-soft text-ok",
  normal: "bg-info-soft text-info",
  hard: "bg-warn-soft text-warn",
  nightmare: "bg-danger-soft text-danger",
};

function ArchiveCardImpl({
  archive,
  selected = false,
  multiSelectMode = false,
  onToggleVisibility,
  onEdit,
  onDelete,
  onToggleSelect,
}: ArchiveCardProps) {
  const { t } = useI18n();
  const levelNameKey = `LevelName_Display.${archive.currentLevel}`;
  const levelName = t(levelNameKey, archive.currentLevel);
  const diffLabel = t(`archiveCard.${archive.archiveDifficulty}`, archive.archiveDifficulty);
  const diffTone = DIFFICULTY_TONE[archive.archiveDifficulty] ?? "bg-surface-2 text-fg-secondary";

  return (
    <article
      data-archive-id={archive.id}
      onClick={() => {
        if (multiSelectMode) onToggleSelect(archive.id);
      }}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-card border bg-card text-fg shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover",
        selected && multiSelectMode
          ? "border-primary ring-2 ring-primary/40"
          : "border-line hover:border-primary/30",
        multiSelectMode && "cursor-pointer",
      )}
    >
      {/* Cover */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-surface-2">
        <img
          src={getLevelImage(archive.currentLevel)}
          alt=""
          loading="lazy"
          draggable={false}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          onError={(e) => {
            (e.target as HTMLImageElement).style.opacity = "0.3";
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />

        {multiSelectMode && (
          <span
            className={cn(
              "absolute top-3 left-3 flex h-6 w-6 items-center justify-center rounded-full border-2 text-[10px] text-white transition",
              selected ? "border-primary bg-primary" : "border-white/80 bg-black/30",
            )}
          >
            {selected && <Icon icon={["fas", "check"]} />}
          </span>
        )}

        <span
          className={cn(
            "absolute top-3 right-3 rounded-pill px-2.5 py-1 text-[10px] font-semibold backdrop-blur-md",
            archive.isVisible ? "bg-black/45 text-emerald-200" : "bg-black/50 text-white/70",
          )}
        >
          {archive.isVisible ? t("archiveCard.visible") : t("archiveCard.hidden")}
        </span>

        <div className="absolute right-3 bottom-2.5 left-3 flex items-end justify-between gap-2">
          <span className="truncate text-[11px] font-medium text-white/90 drop-shadow">{levelName}</span>
          <span className={cn("shrink-0 rounded-pill px-2 py-0.5 text-[10px] font-semibold", diffTone)}>
            {diffLabel}
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold text-fg" title={archive.displayName || archive.name}>
            {archive.displayName || archive.name}
          </h3>
          {archive.displayName && (
            <p className="truncate text-[11px] text-fg-tertiary" title={archive.name}>
              {archive.name}
            </p>
          )}
        </div>

        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <span className="truncate text-[10px] text-fg-tertiary">{formatDate(archive.date)}</span>
          {!multiSelectMode && (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleVisibility({ ...archive, isVisible: !archive.isVisible });
                }}
                title={archive.isVisible ? t("archiveCard.hideLabel") : t("archiveCard.showLabel")}
                className="flex h-7 w-7 items-center justify-center rounded-pill bg-surface-2 text-[11px] text-fg-secondary transition hover:bg-surface-hover hover:text-fg"
              >
                <Icon icon={["fas", archive.isVisible ? "eye" : "eye-slash"]} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(archive);
                }}
                title={t("archiveCard.editLabel")}
                className="flex h-7 w-7 items-center justify-center rounded-pill bg-surface-2 text-[11px] text-fg-secondary transition hover:bg-surface-hover hover:text-fg"
              >
                <Icon icon={["fas", "edit"]} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(archive);
                }}
                title={t("archiveCard.deleteLabel")}
                className="flex h-7 w-7 items-center justify-center rounded-pill bg-danger-soft text-[11px] text-danger transition hover:brightness-95"
              >
                <Icon icon={["fas", "trash"]} />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export const ArchiveCard = memo(ArchiveCardImpl);
export default ArchiveCard;
