import { memo, useMemo, useState } from "react";
import { Bookmark, Download, ThumbsUp } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import type { NexusMod } from "@/services/mods/nexusService";
import { formatNexusRelativeTime, primaryNexusTag } from "@/utils/nexus/catalog";
import { nexusTagLabel } from "@/utils/nexus/tags";
import { cn } from "@/utils/ui/format";
import Icon from "@/components/ui/Icon";

export function CoverPlaceholder({ name }: { name: string }) {
  const clean = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const monogram = (words.length > 1 ? words[0][0] + words[1][0] : clean.slice(0, 2) || "M").toUpperCase();
  return (
    <div
      className="absolute inset-0 overflow-hidden bg-neutral-900"
      style={{
        backgroundImage:
          "radial-gradient(circle at 76% 22%, color-mix(in srgb, var(--color-primary) 38%, transparent), transparent 56%), radial-gradient(circle at 18% 90%, color-mix(in srgb, var(--color-primary) 18%, transparent), transparent 50%)",
      }}
    >
      <span
        aria-hidden="true"
        className="absolute -inset-8 opacity-60"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.1) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
          transform: "rotate(-10deg) scale(1.2)",
        }}
      />
      <span
        aria-hidden="true"
        className="absolute top-1/2 left-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/15"
      />
      <span
        aria-hidden="true"
        className="absolute top-1/2 left-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/25"
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 flex -translate-y-2 items-center justify-center select-none text-5xl leading-none font-black tracking-tight text-white/60"
      >
        {monogram}
      </span>
    </div>
  );
}

export function ModCover({ mod, className, eager = false }: { mod: NexusMod; className?: string; eager?: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const broken = Boolean(mod.cover_url) && failedUrl === mod.cover_url;

  return (
    // No radius here on purpose: the cover follows its clipping container (radius.md §4.6),
    // and that container is the card, which rounds only the top edge — see ModCard.
    <div className={cn("relative h-full w-full overflow-hidden bg-neutral-900", className)}>
      {mod.cover_url && !broken ? (
        <img
          src={mod.cover_url}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onError={() => setFailedUrl(mod.cover_url)}
          className="h-full w-full object-contain"
        />
      ) : (
        <CoverPlaceholder name={mod.name} />
      )}
    </div>
  );
}

/** Fixed meta block height below the 16:9 cover: 32px stats strip + 56px title/category row. */
export const MOD_CARD_EXTRA_HEIGHT = 88;

export const ModCard = memo(function ModCard({
  mod,
  favorite,
  onOpen,
  onToggleFavorite,
}: {
  mod: NexusMod;
  favorite: boolean;
  onOpen: (modId: number) => void;
  onToggleFavorite: (modId: number) => void;
}) {
  const { t, locale } = useI18n();
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }),
    [locale],
  );
  const tag = primaryNexusTag(mod.tags);
  const updatedLabel = useMemo(() => formatNexusRelativeTime(mod.updated_ts, locale), [mod.updated_ts, locale]);
  const hint = mod.author ? `${mod.name} · ${mod.author}` : mod.name;

  return (
    // Shadow, not outline: `shadow-media` is a real two-layer drop shadow with no 1px
    // hairline, so the rounded bottom corners read as depth instead of a drawn stroke.
    <article
      className="group relative flex h-full w-full flex-col overflow-hidden rounded-surface bg-surface-2 shadow-media transition-shadow duration-150 hover:shadow-media-hover"
      style={{ contain: "layout" }}
    >
      {/* One hit area for the whole card: the cover, the stats strip and the title row are the
          same target, so there is no dead band in the middle. It is a real button, so keyboard,
          middle-click and screen readers keep working. z-10 because the cover stage is itself
          positioned and would otherwise paint over it; the favourite stays a separate target at z-20. */}
      <button
        type="button"
        onClick={() => onOpen(mod.mod_id)}
        title={hint}
        aria-label={`${mod.name} · ${t("mods.nexus.viewDetails")}`}
        className="absolute inset-0 z-10 rounded-surface focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      />

      {/* Cover stage: the art's bottom edge stays square inside the card's rounded surface,
          because the stage (and the img) never set a radius of their own. */}
      <div className="relative min-h-0 w-full flex-1 overflow-hidden">
        <ModCover mod={mod} />
      </div>

      {/* Attached stats strip below the cover — separated from the art by a solid border. */}
      <div className="flex h-8 shrink-0 items-center justify-between gap-3 border-y border-fg/10 bg-fg/[0.055] px-4 text-[11px] tabular-nums text-fg-secondary">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <Icon icon={Download} className="h-3 w-3 text-fg-tertiary" />
            {numbers.format(mod.downloads)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Icon icon={ThumbsUp} className="h-3 w-3 text-fg-tertiary" />
            {numbers.format(mod.endorsements)}
          </span>
        </div>
        {mod.version ? (
          <span className="max-w-24 truncate font-mono text-[11px] text-fg-tertiary">{mod.version}</span>
        ) : (
          updatedLabel && <span className="shrink-0 text-[11px] text-fg-tertiary">{updatedLabel}</span>
        )}
      </div>

      {/* Solid card body: title, accent category + author, and the single favorite action. */}
      <div className="flex h-14 shrink-0 items-center gap-2 px-4">
        <div className="min-w-0 flex-1 text-left">
          <p className="truncate text-[13px] leading-5 font-semibold text-fg transition-colors duration-150 group-hover:text-primary">
            {mod.name}
          </p>
          <div className="mt-1 flex items-center gap-1 text-xs leading-4">
            {tag ? <span className="shrink-0 font-medium text-primary">{nexusTagLabel(tag, t)}</span> : null}
            {tag && mod.author && (
              <span aria-hidden="true" className="shrink-0 text-fg-tertiary">
                ·
              </span>
            )}
            {mod.author ? (
              <span className="truncate text-fg-tertiary">{mod.author}</span>
            ) : (
              !tag && updatedLabel && <span className="truncate text-fg-tertiary">{updatedLabel}</span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onToggleFavorite(mod.mod_id)}
          aria-pressed={favorite}
          aria-label={favorite ? t("mods.nexus.unfavorite") : t("mods.nexus.favorite")}
          title={favorite ? t("mods.nexus.unfavorite") : t("mods.nexus.favorite")}
          className={cn(
            "relative z-20 flex h-8 w-8 shrink-0 items-center justify-center rounded-control transition-colors duration-150",
            favorite ? "bg-primary/10 text-primary" : "text-fg-tertiary hover:bg-fg/[0.06] hover:text-fg",
          )}
        >
          <Icon icon={Bookmark} className={cn("h-4 w-4", favorite && "fill-current")} />
        </button>
      </div>
    </article>
  );
});

export function ModCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-surface bg-surface-2 shadow-media">
      <div className="aspect-video animate-pulse bg-neutral-900" />
      <div className="h-8 border-y border-fg/10 bg-fg/[0.055]" />
      <div className="flex h-14 flex-col justify-center gap-1 px-4">
        <div className="h-3.5 w-3/4 animate-pulse rounded-mark bg-fg/[0.06]" />
        <div className="h-3 w-1/3 animate-pulse rounded-mark bg-fg/[0.045]" />
      </div>
    </div>
  );
}
