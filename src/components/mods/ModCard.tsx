import { useMemo, useState } from "react";
import { Bookmark, Download, Package } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import type { NexusMod } from "@/services/nexusService";
import { formatNexusRelativeTime, primaryNexusTag } from "@/utils/nexusCatalog";
import { nexusTagLabel } from "@/utils/nexusTags";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

const COVER_SHADE = "linear-gradient(180deg, rgba(0,0,0,0.02) 48%, rgba(0,0,0,0.74) 100%)";

function CoverPlaceholder({ name }: { name: string }) {
  const monogram = Array.from(name.trim())[0]?.toUpperCase() || "M";
  return (
    <div
      className="absolute inset-0 overflow-hidden bg-surface-2"
      style={{
        backgroundImage:
          "radial-gradient(circle at 82% 16%, color-mix(in srgb, var(--color-primary) 24%, transparent), transparent 52%), linear-gradient(145deg, color-mix(in srgb, var(--color-surface-2) 72%, var(--color-primary) 28%), var(--color-surface-2))",
      }}
    >
      <span
        aria-hidden="true"
        className="absolute -inset-8 opacity-35"
        style={{
          backgroundImage:
            "linear-gradient(to right, color-mix(in srgb, var(--color-primary) 14%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--color-primary) 14%, transparent) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
          transform: "rotate(-12deg) scale(1.2)",
        }}
      />
      <span aria-hidden="true" className="absolute -top-12 -right-10 h-40 w-40 rounded-full border border-primary/15" />
      <span aria-hidden="true" className="absolute -top-6 -right-2 h-24 w-24 rounded-full border border-primary/15" />
      <span
        aria-hidden="true"
        className="absolute -bottom-7 left-3 select-none text-[112px] leading-none font-black tracking-tighter text-primary/20"
      >
        {monogram}
      </span>
      <Icon icon={Package} className="absolute top-4 right-4 h-5 w-5 text-primary/45" />
    </div>
  );
}

export function ModCover({ mod, className, eager = false }: { mod: NexusMod; className?: string; eager?: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const broken = Boolean(mod.cover_url) && failedUrl === mod.cover_url;

  return (
    <div className={cn("relative overflow-hidden bg-surface-2", className)}>
      {mod.cover_url && !broken ? (
        <img
          src={mod.cover_url}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onError={() => setFailedUrl(mod.cover_url)}
          className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out motion-safe:group-hover:scale-[1.04]"
        />
      ) : (
        <CoverPlaceholder name={mod.name} />
      )}
    </div>
  );
}

export function ModCard({
  mod,
  favorite,
  onOpen,
  onToggleFavorite,
}: {
  mod: NexusMod;
  favorite: boolean;
  onOpen: () => void;
  onToggleFavorite: () => void;
}) {
  const { t, locale } = useI18n();
  const downloads = useMemo(
    () => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }),
    [locale],
  );
  const tag = primaryNexusTag(mod.tags);
  const updated = formatNexusRelativeTime(mod.updated_ts, locale);

  return (
    <article
      className="group flex h-full flex-col overflow-hidden rounded-surface border border-line bg-surface text-left shadow-card transition-[border-color,box-shadow] duration-200 ease-out hover:border-line-strong hover:shadow-card-hover"
      style={{ contain: "layout" }}
    >
      <div className="relative min-h-0 flex-1 bg-surface-2">
        <button
          type="button"
          onClick={onOpen}
          aria-label={`${mod.name} · ${t("mods.nexus.viewDetails")}`}
          className="absolute inset-0 w-full overflow-hidden text-left focus-visible:outline-offset-[-3px]"
        >
          <ModCover mod={mod} className="h-full w-full" />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ background: COVER_SHADE }}
          />
          {tag && (
            <span className="absolute top-2.5 left-2.5 max-w-[calc(100%-4rem)] truncate rounded-mark bg-black/55 px-1.5 py-0.5 text-[10px] leading-4 font-medium text-white backdrop-blur-sm">
              {nexusTagLabel(tag, t)}
            </span>
          )}
          <span className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2 text-[11px] font-medium text-white/90">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Icon icon={Download} className="h-3 w-3" />
              {downloads.format(mod.downloads)}
            </span>
            {mod.version && (
              <span className="max-w-24 truncate rounded-mark bg-black/35 px-1.5 py-0.5 font-mono text-[10px] leading-3.5 text-white/85">
                {mod.version}
              </span>
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleFavorite}
          aria-pressed={favorite}
          aria-label={favorite ? t("mods.nexus.unfavorite") : t("mods.nexus.favorite")}
          title={favorite ? t("mods.nexus.unfavorite") : t("mods.nexus.favorite")}
          className={cn(
            "absolute top-2.5 right-2.5 z-10 flex h-7 w-7 items-center justify-center rounded-control backdrop-blur-sm transition-[background-color,color,transform] duration-150 active:scale-95",
            favorite
              ? "bg-primary text-white shadow-sm"
              : "bg-black/45 text-white/80 hover:bg-black/65 hover:text-white",
          )}
        >
          <Icon icon={Bookmark} className={cn("h-3.5 w-3.5", favorite && "fill-current")} />
        </button>
      </div>

      <button
        type="button"
        onClick={onOpen}
        tabIndex={-1}
        aria-hidden="true"
        className="flex h-20 shrink-0 flex-col justify-between px-4 py-3 text-left focus-visible:outline-none"
      >
        <span className="line-clamp-2 text-sm leading-5 font-semibold text-fg transition-colors duration-150 group-hover:text-primary">
          {mod.name}
        </span>
        <span className="flex items-center gap-1.5 text-[11px] leading-4 text-fg-tertiary">
          <span className="truncate">{mod.author || t("mods.nexus.unknownAuthor")}</span>
          {updated && (
            <>
              <span aria-hidden="true" className="shrink-0 opacity-60">
                ·
              </span>
              <span className="shrink-0">{updated}</span>
            </>
          )}
        </span>
      </button>
    </article>
  );
}

export function ModCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-surface border border-line bg-surface shadow-card">
      <div className="aspect-[16/10] animate-pulse bg-fg/[0.055]" />
      <div className="flex h-20 flex-col justify-between px-4 py-3">
        <div className="h-3.5 w-4/5 animate-pulse rounded-mark bg-fg/[0.07]" />
        <div className="h-3 w-2/5 animate-pulse rounded-mark bg-fg/[0.05]" />
      </div>
    </div>
  );
}
