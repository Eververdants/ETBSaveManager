import { useCardSpringMotion } from "@/hooks/useCardSpringMotion";
import { getLevelImage } from "@/utils/archive/level";
import { cn } from "@/utils/ui/format";
import type { DifficultyValue } from "@/domain/archive/creation";

/** Same hue mapping as ArchiveCard so preview and archive list agree at a glance. */
export const DIFFICULTY_DOT_CLASS: Record<DifficultyValue, string> = {
  easy: "bg-emerald-500",
  normal: "bg-sky-500",
  hard: "bg-amber-500",
  nightmare: "bg-rose-500",
};

export interface CreationPreviewCardProps {
  levelKey: string | null;
  title: string;
  subtitle: string;
  difficulty: DifficultyValue;
  difficultyLabel: string;
  fileNamePreview?: string;
}

/**
 * Live "what you get" card using the exact visual language and spring physics of
 * ArchiveCard: 16:10 artwork, multi-stop scrim, frosted difficulty chip and
 * pointer-tracked sheen. Updates live while typing / picking.
 */
export function CreationPreviewCard({
  levelKey,
  title,
  subtitle,
  difficulty,
  difficultyLabel,
  fileNamePreview,
}: CreationPreviewCardProps) {
  const { rootRef, tiltRef, imageRef, sheenRef, handlers } = useCardSpringMotion();
  const coverKey = levelKey ?? "Level0";

  return (
    <div className="flex flex-col gap-2">
      <article
        ref={rootRef}
        style={{ perspective: "1050px", contain: "layout" }}
        className="group relative rounded-surface outline-none select-none"
        {...handlers}
      >
        <div
          ref={tiltRef}
          className="relative aspect-[16/10] w-full overflow-hidden rounded-surface bg-surface-2 text-white shadow-[0_2px_8px_-2px_rgba(0,0,0,0.14),0_12px_28px_-12px_rgba(0,0,0,0.24)]"
        >
          <img
            ref={imageRef}
            key={coverKey}
            src={getLevelImage(coverKey)}
            alt=""
            draggable={false}
            style={{ transform: "scale(1.04)" }}
            className={cn(
              "absolute inset-0 h-full w-full object-cover transition-[filter,opacity] duration-500 ease-out",
              levelKey ? "saturate-105" : "saturate-50 opacity-60",
            )}
            onError={(e) => {
              e.currentTarget.style.opacity = "0";
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.88)_0%,rgba(0,0,0,0.64)_26%,rgba(0,0,0,0.28)_50%,transparent_74%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/32 to-transparent"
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

          <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-1 rounded-control bg-black/42 px-2 py-1 text-[10.5px] leading-none font-medium text-white/92 ring-1 ring-white/15 backdrop-blur-xl">
            <span className={cn("h-1.5 w-1.5 rounded-full", DIFFICULTY_DOT_CLASS[difficulty])} />
            {difficultyLabel}
          </div>

          <div className="absolute inset-x-0 bottom-0 px-4 pt-10 pb-4">
            <h3
              className={cn(
                "truncate text-[15px] leading-5 font-semibold tracking-[-0.015em] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]",
                !title && "text-white/70",
              )}
            >
              {title}
            </h3>
            <p className="mt-1 truncate text-xs leading-4 text-white/78">{subtitle}</p>
          </div>
        </div>
      </article>

      {fileNamePreview && (
        <p dir="ltr" className="truncate px-1 font-mono text-[11px] leading-4 text-fg-tertiary" title={fileNamePreview}>
          {fileNamePreview}
        </p>
      )}
    </div>
  );
}
