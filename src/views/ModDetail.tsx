import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowUpRight, Bookmark, ChevronLeft, RotateCw } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import { resolveNexusError, nexusService, type NexusModDetail } from "@/services/nexusService";
import { useNexusStore } from "@/stores/nexusStore";
import { formatNexusRelativeTime } from "@/utils/nexusCatalog";
import { renderNexusBbcode } from "@/utils/nexusBbcode";
import { nexusTagLabel } from "@/utils/nexusTags";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

/** KB as the API reports it → the shortest readable unit. */
function formatSize(kb: number | null | undefined): string {
  if (!kb || kb <= 0) return "—";
  if (kb < 1024) return `${kb} KB`;
  return `${(kb / 1024).toFixed(kb / 1024 >= 10 ? 0 : 1)} MB`;
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-fg-tertiary">{label}</dt>
      <dd className="min-w-0 truncate text-right text-fg">{children}</dd>
    </div>
  );
}

export default function ModDetail() {
  const { modId } = useParams<{ modId: string }>();
  const navigate = useNavigate();
  const { t, locale } = useI18n();
  const id = Number(modId);
  const catalog = useNexusStore((s) => s.catalog);
  const favorite = useNexusStore((s) => s.favorites.includes(Number(modId)));
  const toggleFavorite = useNexusStore((s) => s.toggleFavorite);
  const setTag = useNexusStore((s) => s.setTag);

  const [detail, setDetail] = useState<NexusModDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!Number.isFinite(id) || id <= 0) {
      setError(t("mods.nexus.error"));
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setDetail(await nexusService.modDetail(id));
    } catch (err) {
      setError(resolveNexusError(err, t));
    } finally {
      setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }),
    [locale],
  );
  const shortDate = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }), [locale]);

  // Rendering BBCode is regex work over a few KB; do it once per mod, not per paint.
  const descriptionHtml = useMemo(() => (detail?.description ? renderNexusBbcode(detail.description) : ""), [detail]);

  // The catalogue already knows every mod, so a dependency can stay in-app.
  const catalogIds = useMemo(() => new Set((catalog?.mods ?? []).map((mod) => mod.mod_id)), [catalog]);

  // Every uploaded file, newest first, with the one Nexus calls MAIN floated to the top.
  const sortedFiles = useMemo(() => {
    if (!detail) return [];
    return [...detail.files].sort((a, b) => {
      const mainDelta = Number(b.category === "MAIN") - Number(a.category === "MAIN");
      return mainDelta !== 0 ? mainDelta : b.uploaded_ts - a.uploaded_ts;
    });
  }, [detail]);

  const openExternal = async (url: string) => {
    try {
      await openUrl(url);
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };

  const goBack = () => navigate("/mods");

  if (loading) {
    return (
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-6 pt-4 pb-6" aria-busy="true">
        <div className="h-8 w-24 animate-pulse rounded-control bg-fg/[0.05]" />
        <div className="h-7 w-72 animate-pulse rounded-mark bg-fg/[0.06]" />
        <div className="h-[360px] w-full animate-pulse rounded-surface bg-fg/[0.05]" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_264px]">
          <div className="h-64 animate-pulse rounded-surface bg-fg/[0.04]" />
          <div className="h-64 animate-pulse rounded-surface bg-fg/[0.04]" />
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto flex w-full max-w-[1120px] flex-col items-start gap-4 px-6 pt-4 pb-6">
        <button
          type="button"
          onClick={goBack}
          className="inline-flex h-8 items-center gap-1 rounded-control pr-2 text-xs text-fg-secondary transition-colors duration-150 hover:text-fg"
        >
          <Icon icon={ChevronLeft} className="h-4 w-4" />
          {t("mods.nexus.detail.back")}
        </button>
        <div className="flex w-full items-center justify-center gap-3 rounded-surface border border-line bg-surface py-16 text-xs text-fg-secondary">
          <span>{error ?? t("mods.nexus.error")}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex h-8 items-center gap-1 rounded-control bg-fg/[0.06] px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.1]"
          >
            <Icon icon={RotateCw} className="h-3.5 w-3.5" />
            {t("mods.nexus.detail.retry")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-col px-6 pt-4 pb-6">
      <button
        type="button"
        onClick={goBack}
        className="inline-flex h-8 shrink-0 items-center gap-1 self-start rounded-control pr-2 text-xs text-fg-secondary transition-colors duration-150 hover:text-fg"
      >
        <Icon icon={ChevronLeft} className="h-4 w-4" />
        {t("mods.nexus.detail.back")}
      </button>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-xl leading-7 font-semibold text-fg">{detail.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-tertiary">
            <span className="max-w-60 truncate text-fg-secondary">
              {detail.author || t("mods.nexus.unknownAuthor")}
            </span>
            {detail.version && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px]">{detail.version}</span>
              </>
            )}
            {detail.updated_ts > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{formatNexusRelativeTime(detail.updated_ts, locale)}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => toggleFavorite(detail.mod_id)}
            aria-pressed={favorite}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-control border px-3 text-xs font-medium transition-colors duration-150",
              favorite
                ? "border-primary/30 bg-primary/10 text-primary"
                : "border-line text-fg-secondary hover:bg-fg/[0.05] hover:text-fg",
            )}
          >
            <Icon icon={Bookmark} className={cn("h-3.5 w-3.5", favorite && "fill-current")} />
            {favorite ? t("mods.nexus.unfavorite") : t("mods.nexus.favorite")}
          </button>
          <button
            type="button"
            onClick={() => void openExternal(detail.page_url)}
            className="inline-flex h-9 items-center gap-2 rounded-control bg-primary px-3 text-xs font-semibold text-white transition-colors duration-150 hover:bg-primary-hover"
          >
            {t("mods.nexus.openOnNexus")}
            <Icon icon={ArrowUpRight} className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Cover keeps its own aspect ratio (`object-contain`), so artwork with a
          baked-in logo or title text is never cropped. The dimmed copy behind fills
          the letterbox instead of leaving two black bars. */}
      <div className="relative mt-4 h-[320px] w-full overflow-hidden rounded-surface bg-neutral-900 shadow-media">
        {detail.cover_url ? (
          <>
            <img
              src={detail.cover_url}
              alt=""
              aria-hidden="true"
              loading="eager"
              decoding="async"
              draggable={false}
              className="absolute inset-0 h-full w-full scale-110 object-cover opacity-45"
            />
            <div aria-hidden="true" className="absolute inset-0 bg-neutral-950/45" />
            <img
              src={detail.cover_url}
              alt=""
              loading="eager"
              decoding="async"
              draggable={false}
              className="relative z-10 h-full w-full object-contain"
            />
          </>
        ) : (
          <div className="flex h-full w-full items-center justify-center text-4xl font-black text-white/25">
            {detail.name.slice(0, 2).toUpperCase()}
          </div>
        )}
      </div>

      {detail.summary && (
        <p className="mt-4 text-sm leading-6 text-fg-secondary">{detail.summary.replace(/\s+/g, " ").trim()}</p>
      )}

      {detail.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {detail.tags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => {
                setTag(tag);
                navigate("/mods");
              }}
              className="h-7 rounded-control bg-fg/[0.05] px-2 text-xs text-fg-secondary transition-colors duration-150 hover:bg-primary/12 hover:text-primary"
            >
              {nexusTagLabel(tag, t)}
            </button>
          ))}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_264px]">
        <div className="flex flex-col gap-3">
          {descriptionHtml && (
            <section className="rounded-surface border border-line bg-surface p-4">
              <h2 className="text-xs font-medium text-fg-tertiary">{t("mods.nexus.detail.about")}</h2>
              {/* Author-written BBCode, escaped and whitelisted by renderNexusBbcode. */}
              <div className="nexus-bbcode mt-3" dangerouslySetInnerHTML={{ __html: descriptionHtml }} />
            </section>
          )}

          {sortedFiles.length > 0 && (
            <section className="rounded-surface border border-line bg-surface p-4">
              <h2 className="text-xs font-medium text-fg-tertiary">{t("mods.nexus.detail.files")}</h2>
              <div className="mt-3 flex items-baseline gap-3 text-[11px] text-fg-tertiary">
                <span className="min-w-0 flex-1">{t("mods.nexus.detail.fileName")}</span>
                <span className="w-20 shrink-0">{t("mods.nexus.detail.version")}</span>
                <span className="w-20 shrink-0 text-right">{t("mods.nexus.detail.size")}</span>
                <span className="w-28 shrink-0 text-right">{t("mods.nexus.detail.uploaded")}</span>
              </div>
              <ul className="mt-1 flex flex-col">
                {sortedFiles.map((file) => (
                  <li
                    key={`${file.name}-${file.version}-${file.uploaded_ts}`}
                    className="flex items-baseline gap-3 border-t border-line py-1.5 text-xs"
                  >
                    <span className="flex min-w-0 flex-1 items-baseline gap-2">
                      <span className="min-w-0 truncate text-fg">{file.name}</span>
                      {file.category === "MAIN" && (
                        <span className="shrink-0 text-[10px] text-primary">{t("mods.nexus.detail.mainFile")}</span>
                      )}
                    </span>
                    <span className="w-20 shrink-0 truncate font-mono text-[11px] text-fg-secondary">
                      {file.version}
                    </span>
                    <span className="w-20 shrink-0 text-right text-[11px] tabular-nums text-fg-tertiary">
                      {formatSize(file.size_kb)}
                    </span>
                    <span className="w-28 shrink-0 text-right text-[11px] tabular-nums text-fg-secondary">
                      {shortDate.format(new Date(file.uploaded_ts * 1000))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-3">
          <section className="rounded-surface border border-line bg-surface p-3">
            <dl className="flex flex-col gap-2 text-xs">
              {detail.version && <InfoRow label={t("mods.nexus.detail.version")}>{detail.version}</InfoRow>}
              <InfoRow label={t("mods.nexus.detail.downloads")}>{numbers.format(detail.downloads)}</InfoRow>
              <InfoRow label={t("mods.nexus.detail.endorsements")}>{numbers.format(detail.endorsements)}</InfoRow>
              {detail.created_at && (
                <InfoRow label={t("mods.nexus.detail.published")}>
                  {shortDate.format(new Date(detail.created_at))}
                </InfoRow>
              )}
              {detail.updated_at && (
                <InfoRow label={t("mods.nexus.detail.updated")}>
                  {shortDate.format(new Date(detail.updated_at))}
                </InfoRow>
              )}
            </dl>
          </section>

          {detail.requirements.length > 0 && (
            <section className="rounded-surface border border-line bg-surface p-3">
              <h2 className="text-[11px] font-medium tracking-wide text-fg-tertiary uppercase">
                {t("mods.nexus.detail.requires")}
              </h2>
              <ul className="mt-2 flex flex-col gap-1">
                {detail.requirements.map((req) => {
                  const inApp = !req.external && req.mod_id > 0 && catalogIds.has(req.mod_id);
                  return (
                    <li key={`${req.mod_id}-${req.name}`}>
                      <button
                        type="button"
                        onClick={() => {
                          if (inApp) navigate(`/mods/${req.mod_id}`);
                          else if (req.url) void openExternal(req.url);
                        }}
                        className="group inline-flex w-full items-center gap-1 rounded-control py-1 text-left text-xs text-fg-secondary transition-colors duration-150 hover:text-primary"
                      >
                        <span className="min-w-0 truncate">{req.name}</span>
                        <Icon
                          icon={inApp ? ChevronLeft : ArrowUpRight}
                          className={cn(
                            "h-3 w-3 shrink-0 opacity-0 transition-opacity duration-150 group-hover:opacity-70",
                            inApp && "rotate-180",
                          )}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
