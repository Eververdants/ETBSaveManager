import type { KeyboardEvent } from "react";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useCardSpringMotion } from "@/hooks/useCardSpringMotion";
import { getLevelImage } from "@/utils/levelUtils";
import type { DifficultyKey } from "@/utils/editArchiveState";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

export const DIFFICULTY_DOT_CLASS: Record<DifficultyKey, string> = {
  easy: "bg-emerald-500",
  normal: "bg-sky-500",
  hard: "bg-amber-500",
  nightmare: "bg-rose-500",
};

interface EditPreviewCardProps {
  name: string;
  levelKey: string;
  difficulty: DifficultyKey;
  onOpenLevel: () => void;
}

/** Live archive cover with the exact spring lift, tilt, parallax and sheen of ArchiveCard. */
export default function EditPreviewCard({ name, levelKey, difficulty, onOpenLevel }: EditPreviewCardProps) {
  const { t } = useI18n();
  const { rootRef, tiltRef, imageRef, sheenRef, handlers } = useCardSpringMotion<HTMLImageElement>();
  const levelName = t(`LevelName_Display.${levelKey}`, levelKey);
  const displayName = name.trim() || levelName;

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onOpenLevel();
  };

  return (
    <article
      ref={rootRef}
      role="button"
      tabIndex={0}
      aria-label={`${t("editArchive.changeLevel")}: ${levelName}`}
      title={t("editArchive.changeLevel")}
      style={{ perspective: "1050px", contain: "layout" }}
      onClick={onOpenLevel}
      onKeyDown={handleKeyDown}
      {...handlers}
      className="group relative cursor-pointer rounded-surface outline-none select-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div
        ref={tiltRef}
        className="relative aspect-[16/10] w-full overflow-hidden rounded-surface bg-surface-2 text-white shadow-[0_4px_20px_-6px_rgba(0,0,0,0.2)] transition-[box-shadow] duration-300 ease-out group-hover:shadow-[0_24px_48px_-16px_rgba(0,0,0,0.38)]"
      >
        <div className="absolute inset-0 bg-gradient-to-br from-primary/30 via-surface-2 to-surface-2">
          <img
            ref={imageRef}
            src={getLevelImage(levelKey)}
            alt=""
            decoding="async"
            draggable={false}
            style={{ transform: "scale(1.04)" }}
            className="h-full w-full object-cover saturate-105"
            onError={(e) => {
              e.currentTarget.style.opacity = "0";
            }}
          />
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.88)_0%,rgba(0,0,0,0.62)_26%,rgba(0,0,0,0.24)_52%,transparent_76%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/30 to-transparent"
        />
        <div
          ref={sheenRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 mix-blend-soft-light"
          style={{
            background:
              "radial-gradient(280px circle at var(--mx, 50%) var(--my, 50%), rgba(255,255,255,0.6), transparent 65%)",
          }}
        />

        <div className="pointer-events-none absolute top-3 left-3 flex h-6 items-center gap-1 rounded-control bg-black/45 px-2 text-xs font-medium text-white/95 backdrop-blur-xl">
          <span className={cn("h-2 w-2 rounded-full", DIFFICULTY_DOT_CLASS[difficulty])} />
          {t(`editArchive.difficultyLevels.${difficulty}`)}
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-control bg-black/40 text-white/90 backdrop-blur-xl transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-105"
        >
          <Icon icon={ArrowUpRight} className="h-4 w-4" />
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 px-4 pt-10 pb-4">
          <p className="text-xs font-medium text-white/68">{t("editArchive.currentLevelLabel")}</p>
          <h2 className="mt-1 truncate text-xl font-semibold tracking-tight text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.35)]">
            {levelName}
          </h2>
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="truncate font-mono text-xs text-white/65">{levelKey}</p>
            <span className="flex h-7 shrink-0 items-center gap-1 rounded-control bg-white/16 px-2 text-xs font-medium text-white backdrop-blur-md transition-colors duration-200 group-hover:bg-white/26">
              {t("common.edit")}
              <Icon icon={ChevronRight} className="h-3 w-3" />
            </span>
          </div>
          <p className="sr-only">{displayName}</p>
        </div>
      </div>
    </article>
  );
}
