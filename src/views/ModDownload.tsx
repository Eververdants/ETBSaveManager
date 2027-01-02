import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { openPath } from "@tauri-apps/plugin-opener";
import { ArrowLeft, CircleAlert, CircleCheck, Download, LoaderCircle, Package, RefreshCw } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import { nexusDownloads, nexusService, resolveNexusError } from "@/services/mods/nexusService";
import { useDownloadStore, type DownloadItem } from "@/stores/downloadStore";
import { nexusFilesUrl } from "@/utils/nexus/detail";
import Icon from "@/components/ui/Icon";
import SpringPressButton from "@/components/mods/SpringPressButton";
import DownloadGuideRail from "@/components/mods/DownloadGuideRail";
import { cn } from "@/utils/ui/format";

interface DownloadState {
  modName?: string;
  url?: string;
  fileId?: number;
  fileName?: string;
}

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

const ELEVATED_CARD_BG = "color-mix(in srgb, var(--bg-elevated) 88%, white)";
const OK_CONTRAST = "color-mix(in srgb, var(--color-success) 36%, var(--text-primary) 64%)";

const ICON_BUTTON_CLASS = cn(
  "flex h-10 w-10 shrink-0 items-center justify-center rounded-control text-fg-secondary transition-colors duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.06] hover:text-fg",
  FOCUS_RING,
);

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

export default function ModDownload() {
  const { modId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useI18n();
  const state = (location.state ?? {}) as DownloadState;
  const id = Number(modId);
  const queryFileId = Number(new URLSearchParams(location.search).get("file_id") ?? "") || 0;
  const fileId = queryFileId || state.fileId || 0;

  const initialUrl = state.url && state.modName ? state.url : "";
  const [url, setUrl] = useState(initialUrl);
  const [modName, setModName] = useState(state.modName ?? "");
  // Kept in refs so async detail loads / locale switches do not tear down and
  // recreate the native Nexus WebView overlay.
  const modNameRef = useRef(modName);
  const tRef = useRef(t);
  useEffect(() => {
    modNameRef.current = modName;
    tRef.current = t;
  }, [modName, t]);
  const [fileName, setFileName] = useState(state.fileName ?? "");
  const [loading, setLoading] = useState(!initialUrl);
  const [error, setError] = useState<string | null>(null);
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [authTick, setAuthTick] = useState(0);
  const [downloadDir, setDownloadDir] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refreshTimerRef = useRef<number | null>(null);
  const [jobId, setJobId] = useState<string | null>(
    () =>
      useDownloadStore.getState().items.find((item) => item.mod_id === id && item.state === "downloading")?.id ?? null,
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);

  // Results that were already in the store before this page opened must not
  // pop the mask; a fresh download event is a new id and will be tracked.
  const [ignoredIds] = useState<Set<string>>(
    () =>
      new Set(
        useDownloadStore
          .getState()
          .items.filter((item) => item.mod_id === id && item.state !== "downloading")
          .map((item) => item.id),
      ),
  );

  const items = useDownloadStore((s) => s.items);
  const job = jobId ? items.find((item) => item.id === jobId) : undefined;
  const maskCovering = Boolean(job);
  const overlayHidden = maskCovering || searchOpen;
  const overlayHiddenRef = useRef(overlayHidden);
  useEffect(() => {
    overlayHiddenRef.current = overlayHidden;
  }, [overlayHidden]);

  useEffect(() => {
    const newest = items.find((item) => item.mod_id === id);
    if (!newest || newest.id === jobId || ignoredIds.has(newest.id)) return;
    setJobId(newest.id);
  }, [items, id, jobId, ignoredIds]);

  useEffect(() => {
    if (!Number.isFinite(id) || id <= 0 || initialUrl) return;
    let cancelled = false;
    setLoading(true);
    nexusService
      .modDetail(id)
      .then((detail) => {
        if (cancelled) return;
        const filesUrl = nexusFilesUrl(detail.page_url);
        setModName(detail.name);
        const chosen = fileId ? detail.files.find((file) => file.file_id === fileId) : undefined;
        if (chosen?.name) setFileName(chosen.name);
        setUrl(fileId ? `${filesUrl}&file_id=${fileId}` : filesUrl);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(resolveNexusError(err, t));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, fileId, initialUrl, t]);

  useEffect(() => {
    let cancelled = false;
    nexusDownloads
      .dir()
      .then((dir) => {
        if (!cancelled) setDownloadDir(dir);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onSearchVisibility = (event: Event) => {
      const open = (event as CustomEvent<{ open?: boolean }>).detail?.open;
      setSearchOpen(Boolean(open));
    };
    window.addEventListener("global-search-visibility", onSearchVisibility);
    return () => window.removeEventListener("global-search-visibility", onSearchVisibility);
  }, []);

  // Only chrome outside the embed frame moves. The embed rect itself never
  // animates transforms, so the native child window stays pixel-locked to it.
  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animations: Animation[] = [];
    [headerRef.current, guideRef.current].forEach((element, index) => {
      if (!element || typeof element.animate !== "function") return;
      animations.push(
        element.animate(
          [
            { opacity: 0, transform: "translate3d(0, -8px, 0)" },
            { opacity: 1, transform: "translate3d(0, 0, 0)" },
          ],
          {
            duration: 340,
            delay: index * 40,
            easing: "cubic-bezier(0.22, 1.2, 0.36, 1)",
            fill: "backwards",
          },
        ),
      );
    });
    return () => animations.forEach((animation) => animation.cancel());
  }, []);

  useEffect(() => {
    if (!url) return;
    const element = containerRef.current;
    if (!element) return;
    let disposed = false;

    const bounds = () => {
      const rect = element.getBoundingClientRect();
      return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
    };

    const open = async () => {
      try {
        await invoke("nexus_embed_open", {
          url,
          modId: id,
          modName: modNameRef.current || `Mod ${id}`,
          fileId: fileId || null,
          ...bounds(),
        });
        if (!disposed && overlayHiddenRef.current) {
          await invoke("nexus_embed_set_visible", { visible: false });
        }
      } catch (err) {
        if (!disposed) notify.error(resolveNexusError(err, tRef.current));
      }
    };

    const resize = () => {
      if (disposed) return;
      void invoke("nexus_embed_resize", bounds()).catch(() => {});
    };

    void open();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    if (headerRef.current) observer.observe(headerRef.current);
    if (guideRef.current) observer.observe(guideRef.current);
    window.addEventListener("resize", resize);
    const firstFrame = requestAnimationFrame(resize);
    const secondFrame = requestAnimationFrame(() => requestAnimationFrame(resize));

    return () => {
      disposed = true;
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      void invoke("nexus_embed_close").catch(() => {});
    };
  }, [url, id, fileId]);

  useEffect(() => {
    if (!url) return;
    void invoke("nexus_embed_set_visible", { visible: !overlayHidden }).catch(() => {});
  }, [overlayHidden, url]);

  // Re-read the live session instead of caching it: cookies can expire or be
  // cleared by Nexus security at any time, so every check asks the WebView.
  useEffect(() => {
    if (!url || maskCovering) return;
    let cancelled = false;
    const check = async () => {
      try {
        const result = await invoke<boolean | null>("nexus_embed_login_state");
        if (!cancelled && result !== null) setLoggedIn(result);
      } catch {
        /* keep the last known state */
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [url, maskCovering, authTick]);

  useEffect(() => {
    if (!url) return;
    const recheck = () => setAuthTick((tick) => tick + 1);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, [url]);

  useEffect(
    () => () => {
      if (refreshTimerRef.current !== null) window.clearTimeout(refreshTimerRef.current);
    },
    [],
  );

  const completedJobId = job?.state === "completed" ? job.id : null;
  useEffect(() => {
    if (!completedJobId) return;
    const timer = window.setTimeout(() => {
      navigate(`/mods/${id}`, { replace: true });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [completedJobId, id, navigate]);

  const refresh = async () => {
    if (maskCovering) return;
    setLoggedIn(null);
    setRefreshing(true);
    try {
      await invoke("nexus_embed_reload");
      setAuthTick((tick) => tick + 1);
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    } finally {
      if (refreshTimerRef.current !== null) window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = window.setTimeout(() => setRefreshing(false), 560);
    }
  };

  const goBack = () => {
    if (job?.state === "downloading" || job?.state === "completed") return;
    navigate(-1);
  };

  const retry = async () => {
    if (job) ignoredIds.add(job.id);
    setJobId(null);
    setLoggedIn(null);
    try {
      await invoke("nexus_embed_reload");
      setAuthTick((tick) => tick + 1);
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };

  const openFolder = useCallback(async () => {
    try {
      const dir = downloadDir || (await nexusDownloads.dir());
      await openPath(dir);
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  }, [downloadDir, t]);

  const backLocked = job?.state === "downloading" || job?.state === "completed";

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-hidden bg-canvas p-6">
      <header ref={headerRef} className="flex shrink-0 items-center gap-3 rounded-surface bg-surface p-2 shadow-card">
        <SpringPressButton
          onClick={goBack}
          disabled={backLocked}
          ariaLabel={t("mods.nexus.download.back")}
          title={t("mods.nexus.download.back")}
          className={ICON_BUTTON_CLASS}
        >
          <Icon icon={ArrowLeft} className="h-4 w-4" />
        </SpringPressButton>

        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-fg/[0.06] text-fg">
          <Icon icon={Package} className="h-5 w-5" />
        </span>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] leading-5 font-semibold text-fg">
            {modName || t("mods.nexus.download.title")}
          </h1>
          <p className="mt-1 h-4 truncate text-xs leading-4 text-fg-tertiary" title={fileName || undefined}>
            {fileName}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <SpringPressButton
            onClick={() => void refresh()}
            disabled={maskCovering}
            ariaLabel={t("mods.nexus.download.refresh")}
            title={t("mods.nexus.download.refresh")}
            className={ICON_BUTTON_CLASS}
          >
            <Icon icon={RefreshCw} className={cn("h-4 w-4", refreshing && "animate-spin")} />
          </SpringPressButton>
        </div>
      </header>

      <div ref={guideRef} className="shrink-0">
        <DownloadGuideRail
          loggedIn={loggedIn}
          started={Boolean(job)}
          downloading={job?.state === "downloading"}
          completed={job?.state === "completed"}
          failed={job?.state === "failed" || job?.state === "cancelled"}
          downloadDir={downloadDir}
          onOpenFolder={() => void openFolder()}
        />
      </div>

      <section className="relative flex min-h-0 min-w-0 flex-1 rounded-surface bg-surface p-2 shadow-card">
        <div
          ref={containerRef}
          data-nexus-embed="body"
          className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-control bg-surface-2"
        >
          {(loading || !url) && !error && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-fg-tertiary">
              <span className="flex h-12 w-12 items-center justify-center rounded-surface bg-fg/[0.06] text-fg-secondary">
                <Icon icon={LoaderCircle} className="h-5 w-5" spin />
              </span>
              <p className="text-xs">{t("mods.nexus.download.loadingPage")}</p>
            </div>
          )}
          {error && (
            <div className="absolute inset-x-3 top-3 z-10 rounded-control bg-danger-soft px-3 py-2 text-xs text-danger">
              {error}
            </div>
          )}
          {job && <DownloadMask job={job} onRetry={() => void retry()} />}
        </div>
      </section>
    </div>
  );
}

function DownloadMask({ job, onRetry }: { job: DownloadItem; onRetry: () => void }) {
  const { t } = useI18n();
  const cardRef = useRef<HTMLDivElement>(null);
  const downloading = job.state === "downloading";
  const completed = job.state === "completed";
  const failed = job.state === "failed" || job.state === "cancelled";
  const percent = job.total > 0 ? Math.min(100, Math.max(0, Math.round((job.received / job.total) * 100))) : null;
  const sizeText = formatBytes(job.received);
  const errorText = failed
    ? job.state === "cancelled"
      ? t("mods.nexus.download.maskCancelled")
      : resolveNexusError(new Error(job.error ?? "nexus-download-interrupted"), t)
    : "";

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const progressRatio = percent === null ? (failed ? 1 : 0.22) : percent / 100;
  const dashOffset = circumference * (1 - progressRatio);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof card.animate !== "function") {
      return;
    }
    const animation = card.animate(
      [
        { opacity: 0, transform: "translate3d(0, 8px, 0) scale(0.96)" },
        { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
      ],
      { duration: 320, easing: "cubic-bezier(0.22, 1.2, 0.36, 1)" },
    );
    return () => animation.cancel();
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 z-20 flex items-center justify-center overflow-hidden rounded-control bg-canvas px-6 py-6"
    >
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1/2 left-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-pill opacity-[0.07] blur-3xl",
          completed ? "bg-ok" : failed ? "bg-danger" : "bg-primary",
        )}
      />
      <div
        ref={cardRef}
        style={{ backgroundColor: ELEVATED_CARD_BG }}
        className="relative flex w-full max-w-[360px] flex-col items-center rounded-sheet p-6 text-center shadow-media"
      >
        <div className="relative flex h-28 w-28 items-center justify-center">
          <svg viewBox="0 0 104 104" className="h-28 w-28 -rotate-90" aria-hidden="true">
            <circle cx="52" cy="52" r={radius} fill="none" strokeWidth="6" className="stroke-fg/10" />
            <circle
              cx="52"
              cy="52"
              r={radius}
              fill="none"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{
                stroke: failed ? "var(--color-danger)" : completed ? OK_CONTRAST : "var(--text-primary)",
              }}
              className="transition-[stroke-dashoffset,stroke] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
            />
          </svg>
          <span
            style={completed ? { color: OK_CONTRAST } : undefined}
            className={cn("absolute inset-0 flex items-center justify-center", failed ? "text-danger" : "text-fg")}
          >
            {completed ? (
              <Icon icon={CircleCheck} className="h-8 w-8" />
            ) : failed ? (
              <Icon icon={CircleAlert} className="h-8 w-8" />
            ) : percent !== null ? (
              <span className="text-xl font-semibold tabular-nums text-fg">{percent}%</span>
            ) : (
              <Icon icon={Download} className="h-7 w-7" />
            )}
          </span>
        </div>

        <h2 className="mt-4 text-base font-semibold text-fg">
          {completed
            ? t("mods.nexus.download.maskCompletedTitle")
            : failed
              ? t("mods.nexus.download.maskFailedTitle")
              : t("mods.nexus.download.maskDownloadingTitle")}
        </h2>

        {job.file_name && (
          <p className="mt-1 w-full truncate text-xs text-fg-secondary" title={job.file_name}>
            {job.file_name}
          </p>
        )}

        {downloading && job.total > 0 && (
          <p className="mt-2 text-xs tabular-nums text-fg-tertiary">
            {sizeText} / {formatBytes(job.total)}
          </p>
        )}

        {failed && (
          <>
            <p className="mt-2 text-xs leading-5 text-fg-secondary">{errorText}</p>
            <SpringPressButton
              onClick={onRetry}
              className={cn(
                "mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-control bg-fg px-4 text-xs font-medium text-canvas transition-opacity duration-200 hover:opacity-90",
                FOCUS_RING,
              )}
            >
              <Icon icon={RefreshCw} className="h-4 w-4" />
              {t("mods.nexus.download.retry")}
            </SpringPressButton>
          </>
        )}
      </div>
    </div>
  );
}
