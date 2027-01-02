import { memo } from "react";
import { Check } from "lucide-react";
import { useCardSpringMotion } from "@/hooks/useCardSpringMotion";
import { getLevelImage } from "@/utils/archive/level";
import { cn } from "@/utils/ui/format";
import Icon from "@/components/ui/Icon";

export interface LevelGalleryCardProps {
  levelKey: string;
  label: string;
  selected: boolean;
  /** Batch mode shows the pick's order (1-based); 0 renders a plain check mark. */
  orderNumber?: number;
  /** True when batch mode (badge stays visible even before selection). */
  multi: boolean;
  onToggle: (levelKey: string) => void;
}

/**
 * Level picker card driven by the exact same damped-spring physics as ArchiveCard
 * (lift + tilt + cover parallax + sheen, all velocity-preserving and interruptible).
 */
export const LevelGalleryCard = memo(function LevelGalleryCard({
  levelKey,
  label,
  selected,
  orderNumber = 0,
  multi,
  onToggle,
}: LevelGalleryCardProps) {
  const { rootRef, tiltRef, imageRef, sheenRef, handlers } = useCardSpringMotion();

  return (
    <article
      ref={rootRef}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={label}
      title={label}
      style={{ perspective: "1050px", contain: "layout" }}
      onClick={() => onToggle(levelKey)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle(levelKey);
        }
      }}
      className="group relative cursor-pointer rounded-surface outline-none select-none"
      {...handlers}
    >
      <div
        ref={tiltRef}
        className={cn(
          "relative aspect-[16/10] w-full overflow-hidden rounded-surface bg-surface-2 text-white",
          "transition-[box-shadow] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] group-focus-visible:ring-2 group-focus-visible:ring-primary",
          selected
            ? "ring-2 ring-primary shadow-[0_14px_32px_-12px_var(--color-primary),0_4px_12px_-4px_rgba(0,0,0,0.24)]"
            : "shadow-[0_2px_8px_-2px_rgba(0,0,0,0.12),0_10px_24px_-12px_rgba(0,0,0,0.18)] group-hover:shadow-[0_20px_40px_-14px_rgba(0,0,0,0.32),0_8px_20px_-8px_rgba(0,0,0,0.18)]",
        )}
      >
        <img
          ref={imageRef}
          src={getLevelImage(levelKey)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          style={{ transform: "scale(1.04)" }}
          className="absolute inset-0 h-full w-full object-cover"
          onError={(e) => {
            e.currentTarget.style.opacity = "0";
          }}
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.86)_0%,rgba(0,0,0,0.5)_28%,rgba(0,0,0,0.12)_56%,transparent_78%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/25 to-transparent"
        />
        <div
          ref={sheenRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 mix-blend-soft-light"
          style={{
            background:
              "radial-gradient(240px circle at var(--mx, 50%) var(--my, 50%), rgba(255,255,255,0.6), transparent 65%)",
          }}
        />

        {/* Selection badge — shares the top-right corner slot like ArchiveCard */}
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-3 right-3 flex h-6 w-6 items-center justify-center rounded-full transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]",
            selected
              ? "scale-100 bg-primary text-white shadow-[0_4px_12px_rgba(0,0,0,0.3)] ring-2 ring-white/90"
              : multi
                ? "bg-black/25 text-transparent ring-2 ring-white/75 backdrop-blur-md group-hover:bg-black/40"
                : "scale-75 bg-black/30 text-transparent opacity-0 ring-2 ring-white/80 backdrop-blur-md group-hover:scale-100 group-hover:opacity-100",
          )}
        >
          {selected &&
            (orderNumber > 0 ? (
              <span key="order" className="text-[11px] leading-none font-bold tabular-nums">
                {orderNumber}
              </span>
            ) : (
              <span key="check" className="block animate-[iconPop_0.32s_cubic-bezier(0.2,1.4,0.4,1)]">
                <Icon icon={Check} className="h-3.5 w-3.5" strokeWidth={2.6} />
              </span>
            ))}
        </span>

        <div className="absolute inset-x-0 bottom-0 px-4 pt-8 pb-3">
          <h3 className="truncate text-sm leading-5 font-semibold tracking-[-0.01em] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]">
            {label}
          </h3>
        </div>
      </div>
    </article>
  );
});
