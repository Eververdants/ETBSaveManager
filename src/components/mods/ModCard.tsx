import { memo, useMemo, useState } from "react";
import { Bookmark, ChevronRight, Download } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import type { NexusMod } from "@/services/nexusService";
import { primaryNexusTag } from "@/utils/nexusCatalog";
import { nexusTagLabel } from "@/utils/nexusTags";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

function CoverPlaceholder({ name }: { name: string }) {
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
    <div className={cn("relative h-full w-full overflow-hidden bg-neutral-900", className)}>
      {mod.cover_url && !broken ? (
        <img
          src={mod.cover_url}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onError={() => setFailedUrl(mod.cover_url)}
          className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out motion-safe:group-hover:scale-[1.05]"
        />
      ) : (
        <CoverPlaceholder name={mod.name} />
      )}
    </div>
  );
}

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
  const downloads = useMemo(
    () => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }),
    [locale],
  );
  const tag = primaryNexusTag(mod.tags);

  return (
    <article
      className="group relative h-full overflow-hidden rounded-surface border border-line bg-neutral-900 text-left shadow-card transition-[border-color,box-shadow] duration-200 ease-out hover:border-primary/40 hover:shadow-card-hover"
      style={{ contain: "layout" }}
    >
      <button
        type="button"
        onClick={() => onOpen(mod.mod_id)}
        title={mod.name}
        aria-label={`${mod.name} · ${t("mods.nexus.viewDetails")}`}
        className="absolute inset-0 w-full overflow-hidden text-left focus-visible:outline-offset-[-3px]"
      >
        <ModCover mod={mod} />

        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/40 to-transparent"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/70 via-black/20 to-transparent"
        />

        {tag && (
          <span className="pointer-events-none absolute top-2 left-2 max-w-[calc(100%-3.5rem)] truncate rounded-mark border border-white/10 bg-black/55 px-1.5 py-0.5 text-[10px] leading-4 font-medium text-white/90">
            {nexusTagLabel(tag, t)}
          </span>
        )}

        <span className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-3 rounded-control border border-white/10 bg-black/60 px-3 py-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm leading-5 font-semibold text-white">{mod.name}</span>
            <span className="mt-1 flex items-center gap-2 text-[11px] leading-4 text-white/65">
              <span className="truncate">{mod.author || t("mods.nexus.unknownAuthor")}</span>
              <span aria-hidden="true" className="shrink-0 text-white/30">
                ·
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
                <Icon icon={Download} className="h-3 w-3" />
                {downloads.format(mod.downloads)}
              </span>
            </span>
          </span>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-pill bg-white/10 text-white transition-colors duration-200 group-hover:bg-white group-hover:text-black">
            <Icon icon={ChevronRight} className="h-4 w-4" />
          </span>
        </span>
      </button>

      <button
        type="button"
        onClick={() => onToggleFavorite(mod.mod_id)}
        aria-pressed={favorite}
        aria-label={favorite ? t("mods.nexus.unfavorite") : t("mods.nexus.favorite")}
        title={favorite ? t("mods.nexus.unfavorite") : t("mods.nexus.favorite")}
        className={cn(
          "absolute top-2 right-2 z-10 flex h-8 w-8 items-center justify-center rounded-control border transition-[background-color,color,border-color] duration-150",
          favorite
            ? "border-primary bg-primary text-white shadow-sm"
            : "border-white/10 bg-black/50 text-white/80 hover:bg-black/70 hover:text-white",
        )}
      >
        <Icon icon={Bookmark} className={cn("h-3.5 w-3.5", favorite && "fill-current")} />
      </button>
    </article>
  );
});

export function ModCardSkeleton() {
  return <div className="aspect-[16/10] animate-pulse rounded-surface border border-line bg-fg/[0.06]" />;
}
