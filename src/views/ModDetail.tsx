import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  ChevronRight,
  CircleAlert,
  Download,
  FileArchive,
  Layers,
  Package,
  RotateCw,
  ThumbsUp,
} from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import {
  resolveNexusError,
  nexusService,
  type NexusFileEntry,
  type NexusModDetail,
} from "@/services/mods/nexusService";
import { startNexusDownload, useDownloadStore } from "@/stores/downloadStore";
import DownloadSheet from "@/components/mods/DownloadSheet";
import ModInstallSheet, { type InstallTarget } from "@/components/mods/ModInstallSheet";
import { useNexusStore } from "@/stores/nexusStore";
import { formatNexusRelativeTime, primaryNexusTag } from "@/utils/nexus/catalog";
import { formatNexusFileSize, mainNexusFile, nexusFilesUrl, sortNexusFiles } from "@/utils/nexus/detail";
import { renderNexusBbcode } from "@/utils/nexus/bbcode";
import { nexusTagLabel } from "@/utils/nexus/tags";
import { cn } from "@/utils/ui/format";
import Icon from "@/components/ui/Icon";
import { CoverPlaceholder } from "@/components/mods/ModCard";

/** Session memory for instant revisits on top of the backend's 24h disk cache. */
const detailCache = new Map<number, NexusModDetail>();
const MAX_MEMORY_DETAILS = 16;
/** Download jobs that already opened the install sheet this session. */
const consumedInstallJobs = new Set<string>();
/** Archive path last installed per mod, so returning to the page keeps the state. */
const installedArchives = new Map<number, string>();
const FILE_GRID = "grid-cols-[minmax(0,1fr)_88px_88px_120px_40px]";

function rememberDetail(detail: NexusModDetail) {
  if (!detailCache.has(detail.mod_id) && detailCache.size >= MAX_MEMORY_DETAILS) {
    const oldest = detailCache.keys().next().value;
    if (oldest !== undefined) detailCache.delete(oldest);
  }
  detailCache.set(detail.mod_id, detail);
}

function formatIsoDate(value: string | null | undefined, formatter: Intl.DateTimeFormat): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : formatter.format(date);
}

function formatUnixDate(tsSeconds: number, formatter: Intl.DateTimeFormat): string {
  return tsSeconds > 0 ? formatter.format(new Date(tsSeconds * 1000)) : "—";
}

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

type DetailTab = "about" | "files";

function ContentSwitch({
  value,
  onChange,
  aboutLabel,
  filesLabel,
  fileCount,
}: {
  value: DetailTab;
  onChange: (next: DetailTab) => void;
  aboutLabel: string;
  filesLabel: string;
  fileCount: number;
}) {
  // Track width is derived: 2 × 104 (column) + 2 × 4 (inset) = 216; height 40 = 32 + 2 × 4.
  // Concentric radius: group 12 = control 8 thumb + p-1 (4px).
  return (
    <div
      role="group"
      aria-label={`${aboutLabel} / ${filesLabel}`}
      className="relative grid h-10 w-[216px] shrink-0 grid-cols-2 rounded-group bg-fg/[0.05] p-1"
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1 left-1 h-8 w-[104px] rounded-control bg-elevated shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]",
          value === "about" ? "translate-x-0" : "translate-x-full",
        )}
      />
      <button
        type="button"
        aria-pressed={value === "about"}
        onClick={() => onChange("about")}
        className={cn(
          "relative z-10 flex h-8 items-center justify-center rounded-control text-xs font-medium transition-colors duration-150",
          FOCUS_RING,
          value === "about" ? "text-fg" : "text-fg-tertiary hover:text-fg",
        )}
      >
        {aboutLabel}
      </button>
      <button
        type="button"
        aria-pressed={value === "files"}
        onClick={() => onChange("files")}
        className={cn(
          "relative z-10 flex h-8 items-center justify-center gap-1 rounded-control text-xs font-medium transition-colors duration-150",
          FOCUS_RING,
          value === "files" ? "text-fg" : "text-fg-tertiary hover:text-fg",
        )}
      >
        <span>{filesLabel}</span>
        {fileCount > 0 && <span className="tabular-nums text-fg-tertiary">{fileCount}</span>}
      </button>
    </div>
  );
}

export default function ModDetail() {
  const { modId } = useParams<{ modId: string }>();
  const id = Number(modId);
  // Keying by id resets attempt/detail state cleanly when jumping between dependencies.
  return <ModDetailPage key={Number.isFinite(id) ? id : "invalid"} id={id} />;
}

function ModDetailPage({ id }: { id: number }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, locale } = useI18n();
  const validId = Number.isFinite(id) && id > 0;
  const catalog = useNexusStore((s) => s.catalog);
  const favorite = useNexusStore((s) => s.favorites.includes(id));
  const toggleFavorite = useNexusStore((s) => s.toggleFavorite);
  const setTag = useNexusStore((s) => s.setTag);
  const initialize = useNexusStore((s) => s.initialize);

  const [detail, setDetail] = useState<NexusModDetail | null>(() => (validId ? (detailCache.get(id) ?? null) : null));
  const [error, setError] = useState<unknown>(() => (validId ? null : new Error("invalid-mod-id")));
  const [loading, setLoading] = useState(() => validId && !detailCache.has(id));
  const [attempt, setAttempt] = useState(0);
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const [contentTab, setContentTab] = useState<DetailTab>("about");
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadFile, setDownloadFile] = useState<NexusFileEntry | null>(null);
  const [installTarget, setInstallTarget] = useState<InstallTarget | null>(null);
  const [installOpen, setInstallOpen] = useState(false);
  const [installedArchive, setInstalledArchive] = useState<string | null>(() => installedArchives.get(id) ?? null);
  const downloadItems = useDownloadStore((s) => s.items);
  const keyStatus = useNexusStore((s) => s.keyStatus);
  const hasKey = Boolean(keyStatus?.configured && keyStatus.valid);
  const isPremium = Boolean(keyStatus?.is_premium);

  useEffect(() => {
    // Warm the shared catalog so in-library prerequisites resolve to in-app routes.
    void initialize();
  }, [initialize]);

  useEffect(() => {
    if (!validId) return;
    if (attempt === 0 && detailCache.has(id)) return;

    let cancelled = false;
    setLoading(true);
    setError(null);
    nexusService
      .modDetail(id)
      .then((result) => {
        if (cancelled) return;
        rememberDetail(result);
        setDetail(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, attempt, validId]);

  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }),
    [locale],
  );
  const shortDate = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }), [locale]);
  const descriptionHtml = useMemo(() => (detail?.description ? renderNexusBbcode(detail.description) : ""), [detail]);
  const sortedFiles = useMemo(() => sortNexusFiles(detail?.files ?? []), [detail]);
  const catalogIds = useMemo(() => new Set((catalog?.mods ?? []).map((mod) => mod.mod_id)), [catalog]);
  const orderedTags = useMemo(() => {
    const tags = detail?.tags ?? [];
    const primary = primaryNexusTag(tags);
    return primary ? [primary, ...tags.filter((tag) => tag !== primary)] : tags;
  }, [detail]);

  // A finished download opens the install sheet once; downloading stays the only manual step.
  useEffect(() => {
    if (!validId || !detail) return;
    const job = downloadItems.find((item) => item.mod_id === id && item.state === "completed" && Boolean(item.path));
    if (!job || !job.path) return;
    const file = detail.files.find((entry) => entry.file_id === job.file_id);
    const nextTarget: InstallTarget = {
      archivePath: job.path,
      fileName: job.file_name,
      fileId: job.file_id,
      version: file?.version || detail.version || "",
    };
    if (!installTarget && job.path !== installedArchive) {
      setInstallTarget(nextTarget);
    }
    if (consumedInstallJobs.has(job.id)) return;
    consumedInstallJobs.add(job.id);
    setInstallTarget(nextTarget);
    setDownloadOpen(false);
    setInstallOpen(true);
  }, [downloadItems, detail, id, validId, installTarget, installedArchive]);

  const openExternal = async (url: string) => {
    try {
      await openUrl(url);
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };

  const goBack = () => {
    const state = location.state as { fromMod?: number } | null;
    navigate(state?.fromMod ? `/mods/${state.fromMod}` : "/mods");
  };

  if (loading && !detail) {
    return (
      <div className="mx-auto flex w-full max-w-[1200px] flex-col px-6 pt-4 pb-12" aria-busy="true">
        <div className="h-8 w-32 animate-pulse rounded-control bg-fg/[0.06]" />
        <div className="mt-4 grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8">
          <div className="aspect-video animate-pulse rounded-surface bg-surface-2 lg:col-span-7" />
          <div className="flex flex-col gap-4 lg:col-span-5">
            <div className="h-8 w-40 animate-pulse rounded-control bg-fg/[0.06]" />
            <div className="h-10 w-3/4 animate-pulse rounded-mark bg-fg/[0.08]" />
            <div className="h-5 w-1/2 animate-pulse rounded-mark bg-fg/[0.05]" />
            <div className="h-16 w-full animate-pulse rounded-control bg-fg/[0.05]" />
            <div className="h-12 w-64 animate-pulse rounded-pill bg-fg/[0.08]" />
          </div>
        </div>
        <div className="mt-8 h-72 animate-pulse rounded-surface bg-surface shadow-media" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="mx-auto flex w-full max-w-[1200px] flex-col px-6 pt-4 pb-12">
        <button
          type="button"
          onClick={goBack}
          className={cn(
            "inline-flex h-8 items-center gap-1 self-start rounded-control px-2 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg",
            FOCUS_RING,
          )}
        >
          <Icon icon={ArrowLeft} className="h-4 w-4" />
          {t("mods.nexus.detail.back")}
        </button>
        <div className="mt-4 flex flex-col items-center rounded-surface bg-surface px-6 py-16 text-center shadow-media">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-danger-soft text-danger">
            <Icon icon={CircleAlert} className="h-5 w-5" />
          </span>
          <p className="mt-4 text-sm text-fg-secondary">
            {error ? resolveNexusError(error, t) : t("mods.nexus.error")}
          </p>
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
              className={cn(
                "inline-flex h-10 items-center gap-2 rounded-control bg-primary px-4 text-xs font-semibold text-white transition-colors duration-150 hover:bg-primary-hover",
                FOCUS_RING,
              )}
            >
              <Icon icon={RotateCw} className="h-4 w-4" />
              {t("mods.nexus.detail.retry")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const mainFile = mainNexusFile(sortedFiles);
  const summary = detail.summary?.replace(/\s+/g, " ").trim() ?? "";
  const coverBroken = Boolean(detail.cover_url) && failedCover === detail.cover_url;
  const filesUrl = nexusFilesUrl(detail.page_url);
  const openFilesInApp = (file?: NexusFileEntry | null) => {
    const url = file ? `${filesUrl}&file_id=${file.file_id}` : filesUrl;
    navigate(`/mods/${detail.mod_id}/download${file ? `?file_id=${file.file_id}` : ""}`, {
      state: { modName: detail.name, url, fileId: file?.file_id, fileName: file?.name },
    });
  };

  const directAvailable = isPremium || detail.direct_download;
  const handleFileAction = async (file: NexusFileEntry) => {
    if (!directAvailable) {
      await openFilesInApp(file);
      return;
    }
    try {
      await startNexusDownload(
        {
          mod_id: detail.mod_id,
          file_id: file.file_id,
          mod_name: detail.name,
          file_name: file.name,
        },
        { modName: detail.name, fileName: file.name },
      );
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };
  const visibleTags = orderedTags.slice(0, 4);
  const extraTags = orderedTags.slice(4);
  const publishedDate = formatIsoDate(detail.created_at, shortDate);
  const updatedDate = formatIsoDate(detail.updated_at, shortDate);

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col px-6 pt-4 pb-12">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={goBack}
          className={cn(
            "inline-flex h-8 items-center gap-1 rounded-control px-2 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg",
            FOCUS_RING,
          )}
        >
          <Icon icon={ArrowLeft} className="h-4 w-4" />
          {t("mods.nexus.detail.back")}
        </button>
      </div>

      {/* Open product hero: artwork and a single decision column, no wrapper box. */}
      <div className="mt-4 grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="relative aspect-video w-full overflow-hidden rounded-surface bg-neutral-950 shadow-media lg:col-span-7">
          {detail.cover_url && !coverBroken ? (
            <>
              <img
                src={detail.cover_url}
                alt=""
                aria-hidden="true"
                loading="eager"
                decoding="async"
                draggable={false}
                className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-2xl"
              />
              <div aria-hidden="true" className="absolute inset-0 bg-neutral-950/35" />
              <img
                src={detail.cover_url}
                alt={detail.name}
                loading="eager"
                decoding="async"
                draggable={false}
                onError={() => setFailedCover(detail.cover_url)}
                className="relative z-10 h-full w-full object-contain"
              />
            </>
          ) : (
            <CoverPlaceholder name={detail.name} />
          )}
        </div>

        <div className="min-w-0 lg:col-span-5">
          {orderedTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {visibleTags.map((tag, index) => (
                <button
                  key={tag}
                  type="button"
                  title={nexusTagLabel(tag, t)}
                  onClick={() => {
                    setTag(tag);
                    navigate("/mods");
                  }}
                  className={cn(
                    "inline-flex h-8 items-center rounded-control px-3 text-xs font-medium transition-colors duration-150",
                    FOCUS_RING,
                    index === 0
                      ? "bg-primary/10 text-primary hover:bg-primary/15"
                      : "bg-fg/[0.05] text-fg-secondary hover:bg-fg/[0.08] hover:text-fg",
                  )}
                >
                  {nexusTagLabel(tag, t)}
                </button>
              ))}
              {extraTags.length > 0 && (
                <span
                  className="inline-flex h-8 items-center rounded-control bg-fg/[0.04] px-2 text-xs tabular-nums text-fg-tertiary"
                  title={extraTags.map((tag) => nexusTagLabel(tag, t)).join(" · ")}
                >
                  +{extraTags.length}
                </span>
              )}
            </div>
          )}

          <h1
            className={cn(
              "break-words text-2xl leading-8 font-semibold tracking-tight text-fg sm:text-3xl sm:leading-10",
              orderedTags.length > 0 && "mt-3",
            )}
          >
            {detail.name}
          </h1>

          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-secondary">
            <span className="max-w-full truncate font-medium">{detail.author || t("mods.nexus.unknownAuthor")}</span>
            {detail.version && (
              <>
                <span aria-hidden="true" className="text-fg-tertiary">
                  ·
                </span>
                <span className="font-mono text-fg-secondary">{detail.version}</span>
              </>
            )}
            {detail.updated_ts > 0 && (
              <>
                <span aria-hidden="true" className="text-fg-tertiary">
                  ·
                </span>
                <span className="text-fg-tertiary">
                  {t("mods.nexus.detail.updatedAgo", { time: formatNexusRelativeTime(detail.updated_ts, locale) })}
                </span>
              </>
            )}
          </div>

          {summary && <p className="mt-4 line-clamp-3 text-sm leading-6 text-fg-secondary">{summary}</p>}

          <dl className="mt-6 flex flex-wrap items-center gap-6">
            <div className="flex flex-col gap-1">
              <dt className="flex items-center gap-1 text-xs text-fg-tertiary">
                <Icon icon={Download} className="h-4 w-4" />
                {t("mods.nexus.detail.downloads")}
              </dt>
              <dd className="text-lg font-semibold tabular-nums text-fg">{numbers.format(detail.downloads)}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="flex items-center gap-1 text-xs text-fg-tertiary">
                <Icon icon={ThumbsUp} className="h-4 w-4" />
                {t("mods.nexus.detail.endorsements")}
              </dt>
              <dd className="text-lg font-semibold tabular-nums text-fg">{numbers.format(detail.endorsements)}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="flex items-center gap-1 text-xs text-fg-tertiary">
                <Icon icon={FileArchive} className="h-4 w-4" />
                {t("mods.nexus.detail.size")}
              </dt>
              <dd className="text-lg font-semibold tabular-nums text-fg">
                {formatNexusFileSize(mainFile?.size_kb || detail.file_size_kb)}
              </dd>
            </div>
          </dl>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setDownloadFile(mainFile);
                setDownloadOpen(true);
              }}
              disabled={!mainFile}
              className={cn(
                "inline-flex h-12 items-center justify-center gap-2 rounded-pill bg-primary px-6 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary-hover",
                !mainFile && "cursor-not-allowed opacity-50",
                FOCUS_RING,
              )}
            >
              <Icon icon={Download} className="h-4 w-4" />
              {t("mods.nexus.download.action")}
            </button>
            <button
              type="button"
              onClick={() => toggleFavorite(detail.mod_id)}
              aria-pressed={favorite}
              className={cn(
                "inline-flex h-12 items-center justify-center gap-2 rounded-pill px-4 text-xs font-medium transition-colors duration-150",
                FOCUS_RING,
                favorite ? "bg-primary/12 text-primary" : "bg-surface-2 text-fg-secondary hover:text-fg",
              )}
            >
              <Icon icon={Bookmark} className={cn("h-4 w-4", favorite && "fill-current")} />
              {favorite ? t("mods.nexus.unfavorite") : t("mods.nexus.favorite")}
            </button>
            {installTarget && installTarget.archivePath !== installedArchive && !installOpen && (
              <button
                type="button"
                onClick={() => setInstallOpen(true)}
                className={cn(
                  "inline-flex h-12 items-center justify-center gap-2 rounded-pill bg-surface-2 px-4 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:text-fg",
                  FOCUS_RING,
                )}
              >
                <Icon icon={Package} className="h-4 w-4" />
                {t("mods.nexus.install.action")}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Prerequisites are a pre-flight check, never a narrow buried sidebar list. */}
      {detail.requirements.length > 0 && (
        <section aria-label={t("mods.nexus.detail.requires")} className="mt-8 rounded-surface bg-surface-2 p-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-surface text-primary">
                <Icon icon={Layers} className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-fg">{t("mods.nexus.detail.requires")}</h2>
                <p className="mt-1 text-xs text-fg-tertiary">{t("mods.nexus.detail.requiresHint")}</p>
              </div>
            </div>
            <ul className="flex flex-wrap items-center gap-2">
              {detail.requirements.map((req) => {
                const inApp = !req.external && req.mod_id > 0 && catalogIds.has(req.mod_id);
                const canOpen = inApp || Boolean(req.url);
                const label = (
                  <>
                    <span className="max-w-56 truncate">{req.name}</span>
                    {canOpen && (
                      <Icon icon={inApp ? ChevronRight : ArrowUpRight} className="h-4 w-4 shrink-0 opacity-60" />
                    )}
                  </>
                );
                return (
                  <li key={`${req.mod_id}-${req.name}`}>
                    {canOpen ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (inApp) navigate(`/mods/${req.mod_id}`);
                          else if (req.url) void openExternal(req.url);
                        }}
                        className={cn(
                          "inline-flex h-8 items-center gap-1 rounded-control bg-surface px-3 text-xs font-medium text-fg transition-colors duration-150 hover:text-primary",
                          FOCUS_RING,
                        )}
                      >
                        {label}
                      </button>
                    ) : (
                      <span className="inline-flex h-8 items-center rounded-control bg-surface px-3 text-xs text-fg-secondary">
                        {label}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}

      {/* macOS-style toolbar track on the page canvas, above a single reading surface. */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <ContentSwitch
          value={contentTab}
          onChange={setContentTab}
          aboutLabel={t("mods.nexus.detail.about")}
          filesLabel={t("mods.nexus.detail.files")}
          fileCount={sortedFiles.length}
        />
        <div className="flex h-10 items-center">
          {contentTab === "files" && (
            <button
              type="button"
              onClick={() => void openFilesInApp()}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-control bg-primary/10 px-3 text-xs font-medium text-primary transition-colors duration-150 hover:bg-primary/15",
                FOCUS_RING,
              )}
            >
              {t("mods.nexus.detail.openFiles")}
              <Icon icon={ArrowUpRight} className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <section className="mt-3 rounded-surface bg-surface p-4 shadow-media sm:p-6">
        {contentTab === "about" ? (
          descriptionHtml ? (
            <div
              key="about"
              className="nexus-bbcode mod-detail-panel max-w-4xl"
              // Author-written BBCode, escaped and whitelisted by renderNexusBbcode.
              dangerouslySetInnerHTML={{ __html: descriptionHtml }}
            />
          ) : (
            <p key="about-empty" className="mod-detail-panel py-8 text-center text-xs text-fg-tertiary">
              {t("mods.nexus.detail.aboutEmpty")}
            </p>
          )
        ) : sortedFiles.length > 0 ? (
          <div key="files" className="mod-detail-panel overflow-x-auto">
            <div className="min-w-[640px]">
              <div
                className={cn(
                  "grid items-center gap-4 border-b border-line px-3 pb-3 text-xs text-fg-tertiary",
                  FILE_GRID,
                )}
              >
                <span>{t("mods.nexus.detail.fileName")}</span>
                <span>{t("mods.nexus.detail.version")}</span>
                <span className="text-right">{t("mods.nexus.detail.size")}</span>
                <span className="text-right">{t("mods.nexus.detail.uploaded")}</span>
                <span aria-hidden="true" />
              </div>
              <ul className="mt-2 flex flex-col gap-1">
                {sortedFiles.map((file) => {
                  const isMain = file.category === "MAIN";
                  return (
                    <li
                      key={`${file.name}-${file.version}-${file.uploaded_ts}`}
                      className={cn(
                        "grid items-center gap-4 rounded-control px-3 py-3 text-xs transition-colors duration-150",
                        FILE_GRID,
                        isMain ? "bg-primary/[0.07]" : "hover:bg-fg/[0.03]",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium text-fg" title={file.name}>
                          {file.name}
                        </span>
                        {isMain && (
                          <span className="inline-flex shrink-0 items-center rounded-pill bg-primary/12 px-2 py-1 text-xs font-medium leading-none text-primary">
                            {t("mods.nexus.detail.mainFile")}
                          </span>
                        )}
                      </span>
                      <span className="truncate font-mono text-fg-secondary" title={file.version}>
                        {file.version || "—"}
                      </span>
                      <span className="text-right tabular-nums text-fg-secondary">
                        {formatNexusFileSize(file.size_kb)}
                      </span>
                      <span className="text-right tabular-nums text-fg-secondary">
                        {formatUnixDate(file.uploaded_ts, shortDate)}
                      </span>
                      <span className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            void handleFileAction(file);
                          }}
                          aria-label={t("mods.nexus.download.action")}
                          title={t("mods.nexus.download.action")}
                          className={cn(
                            "flex h-8 w-8 items-center justify-center rounded-control text-fg-tertiary transition-colors duration-150 hover:bg-primary/12 hover:text-primary",
                            FOCUS_RING,
                          )}
                        >
                          <Icon icon={Download} className="h-4 w-4" />
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        ) : (
          <p key="files-empty" className="mod-detail-panel py-8 text-center text-xs text-fg-tertiary">
            {t("mods.nexus.detail.noFiles")}
          </p>
        )}
      </section>

      <footer className="mt-8 flex flex-wrap items-center justify-between gap-4 px-2 text-xs text-fg-tertiary">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          {publishedDate && (
            <span>
              {t("mods.nexus.detail.published")} · <span className="tabular-nums">{publishedDate}</span>
            </span>
          )}
          {updatedDate && (
            <span>
              {t("mods.nexus.detail.updated")} · <span className="tabular-nums">{updatedDate}</span>
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void openExternal(detail.page_url)}
          className={cn(
            "inline-flex h-8 items-center gap-1 rounded-control px-2 transition-colors duration-150 hover:bg-fg/[0.05] hover:text-fg",
            FOCUS_RING,
          )}
        >
          {t("mods.nexus.openSite")}
          <Icon icon={ArrowUpRight} className="h-4 w-4" />
        </button>
      </footer>

      <DownloadSheet
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        detail={detail}
        file={downloadFile}
        isPremium={isPremium}
        hasKey={hasKey}
      />
      <ModInstallSheet
        open={installOpen}
        onClose={() => setInstallOpen(false)}
        detail={detail}
        target={installTarget}
        onInstalled={() => {
          if (!installTarget) return;
          installedArchives.set(detail.mod_id, installTarget.archivePath);
          setInstalledArchive(installTarget.archivePath);
        }}
      />
    </div>
  );
}
