import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { openPath } from "@tauri-apps/plugin-opener";
import {
  ArrowLeft,
  Check,
  CircleAlert,
  CircleCheck,
  Download,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import { nexusDownloads, nexusService, resolveNexusError } from "@/services/nexusService";
import { useDownloadStore, type DownloadItem } from "@/stores/downloadStore";
import { nexusFilesUrl } from "@/utils/nexusDetail";
import Icon from "@/components/ui/Icon";
import { cn } from "@/lib/utils";

interface DownloadState {
  modName?: string;
  url?: string;
  fileId?: number;
  fileName?: string;
}

type StepTone = "done" | "active" | "pending" | "error";

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas";

const STEP_TONE: Record<StepTone, string> = {
  done: "bg-ok-soft text-ok",
  active: "bg-primary text-white",
  pending: "bg-fg/[0.06] text-fg-tertiary",
  error: "bg-danger-soft text-danger",
};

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
  const [fileName, setFileName] = useState(state.fileName ?? "");
  const [loading, setLoading] = useState(!initialUrl);
  const [error, setError] = useState<string | null>(null);
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [authTick, setAuthTick] = useState(0);
  const [downloadDir, setDownloadDir] = useState("");
  const [jobId, setJobId] = useState<string | null>(
    () => useDownloadStore.getState().items.find((item) => item.mod_id === id && item.state === "downloading")?.id ?? null,
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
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
  const maskCoveringRef = useRef(maskCovering);
  useEffect(() => {
    maskCoveringRef.current = maskCovering;
  }, [maskCovering]);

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
          modName: modName || `Mod ${id}`,
          fileId: fileId || null,
          ...bounds(),
        });
        // A download may already be running when this page opens; make sure the
        // native overlay does not paint above the mask.
        if (!disposed && maskCoveringRef.current) {
          await invoke("nexus_embed_set_visible", { visible: false });
        }
      } catch (err) {
        if (!disposed) notify.error(resolveNexusError(err, t));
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
  }, [url, id, modName, fileId, t]);

  useEffect(() => {
    if (!url) return;
    void invoke("nexus_embed_set_visible", { visible: !maskCovering }).catch(() => {});
  }, [maskCovering, url]);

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
    const timer = window.setInterval(() => void check(), 2500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [url, maskCovering, authTick]);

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
    try {
      await invoke("nexus_embed_reload");
      setAuthTick((tick) => tick + 1);
    } catch (err) {
      notify.error(resolveNexusError(err, t));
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

  const openFolder = async () => {
    try {
      const dir = downloadDir || (await nexusDownloads.dir());
      await openPath(dir);
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };

  const loginDone = loggedIn === true;
  const started = Boolean(job);
  const failed = job?.state === "failed" || job?.state === "cancelled";
  const downloading = job?.state === "downloading";
  const completed = job?.state === "completed";

  const step1Tone: StepTone = loginDone ? "done" : "active";
  const step2Tone: StepTone = loginDone ? (started ? "done" : "active") : "pending";
  const step3Tone: StepTone = completed ? "done" : failed ? "error" : downloading ? "active" : "pending";

  const loginBadge =
    loggedIn === true ? (
      <span className="inline-flex items-center rounded-pill bg-ok-soft px-2 py-1 text-xs leading-none font-medium text-ok">
        {t("mods.nexus.download.stepLoginDone")}
      </span>
    ) : loggedIn === false ? (
      <span className="inline-flex items-center rounded-pill bg-warn-soft px-2 py-1 text-xs leading-none font-medium text-warn">
        {t("mods.nexus.download.stepLoginTodo")}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 rounded-pill bg-fg/[0.06] px-2 py-1 text-xs leading-none font-medium text-fg-tertiary">
        <Icon icon={LoaderCircle} className="h-3 w-3" spin />
        {t("mods.nexus.download.stepLoginChecking")}
      </span>
    );

  const slowDesc = !loginDone
    ? t("mods.nexus.download.stepSlowLockedDesc")
    : started
      ? t("mods.nexus.download.stepSlowDoneDesc")
      : t("mods.nexus.download.stepSlowDesc");

  const saveDesc = completed
    ? t("mods.nexus.download.stepSaveDoneDesc")
    : failed
      ? t("mods.nexus.download.stepSaveFailedDesc")
      : downloading && job
        ? `${t("mods.nexus.download.stepSaveActiveDesc")}${
            job.received > 0 ? ` (${formatBytes(job.received)})` : ""
          }`
        : t("mods.nexus.download.stepSaveDesc");

  const backLocked = job?.state === "downloading" || job?.state === "completed";

  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas">
      <header
        ref={headerRef}
        className="flex items-center gap-4 border-b border-line bg-surface px-6 py-4"
      >
        <button
          type="button"
          onClick={goBack}
          disabled={backLocked}
          aria-label={t("mods.nexus.download.back")}
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg",
            FOCUS_RING,
            backLocked && "pointer-events-none opacity-40",
          )}
        >
          <Icon icon={ArrowLeft} className="h-4 w-4" />
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold text-fg">
            {modName || t("mods.nexus.download.title")}
          </h1>
          {fileName && (
            <p className="mt-1 truncate text-xs leading-5 text-fg-tertiary" title={fileName}>
              {t("mods.nexus.download.targetFile", { file: fileName })}
            </p>
          )}
        </div>

        <span
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-2 rounded-pill px-3 text-xs font-medium",
            loggedIn === true
              ? "bg-ok-soft text-ok"
              : loggedIn === false
                ? "bg-warn-soft text-warn"
                : "bg-fg/[0.05] text-fg-tertiary",
          )}
        >
          {loggedIn === null ? (
            <Icon icon={LoaderCircle} className="h-3.5 w-3.5" spin />
          ) : (
            <span aria-hidden="true" className="h-2 w-2 rounded-pill bg-current" />
          )}
          {loggedIn === true
            ? t("mods.nexus.download.stepLoginDone")
            : loggedIn === false
              ? t("mods.nexus.download.stepLoginTodo")
              : t("mods.nexus.download.stepLoginChecking")}
        </span>

        <button
          type="button"
          onClick={() => void refresh()}
          disabled={maskCovering}
          className={cn(
            "inline-flex h-9 shrink-0 items-center gap-2 rounded-control bg-primary/10 px-3 text-xs font-medium text-primary transition-colors duration-150 hover:bg-primary/15",
            FOCUS_RING,
            maskCovering && "pointer-events-none opacity-40",
          )}
        >
          <Icon icon={RefreshCw} className="h-4 w-4" />
          {t("mods.nexus.download.refresh")}
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[264px] shrink-0 flex-col border-r border-line bg-surface">
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4">
            <h2 className="text-xs font-semibold tracking-wide text-fg-tertiary">
              {t("mods.nexus.download.stepsTitle")}
            </h2>
            <p className="mt-1 text-xs leading-5 text-fg-tertiary">
              {t("mods.nexus.download.stepsIntro")}
            </p>

            <ol className="mt-4 flex flex-col">
              <StepRailItem index={1} tone={step1Tone} title={t("mods.nexus.download.stepLoginTitle")} badge={loginBadge}>
                {loggedIn === true
                  ? t("mods.nexus.download.stepLoginDoneDesc")
                  : loggedIn === false
                    ? t("mods.nexus.download.stepLoginTodoDesc")
                    : t("mods.nexus.download.stepLoginCheckingDesc")}
              </StepRailItem>
              <StepRailItem index={2} tone={step2Tone} title={t("mods.nexus.download.stepSlowTitle")}>
                {slowDesc}
              </StepRailItem>
              <StepRailItem index={3} tone={step3Tone} title={t("mods.nexus.download.stepSaveTitle")} last>
                {saveDesc}
              </StepRailItem>
            </ol>

            <div className="mt-auto pt-4">
              <div className="border-t border-line pt-4">
                <p className="text-xs text-fg-tertiary">{t("mods.nexus.download.saveLocation")}</p>
                <p
                  className="mt-1 truncate text-xs leading-5 font-medium text-fg"
                  title={downloadDir || undefined}
                >
                  {downloadDir || t("mods.nexus.download.saveLocationFallback")}
                </p>
                <button
                  type="button"
                  onClick={() => void openFolder()}
                  className={cn(
                    "mt-3 inline-flex h-8 items-center gap-2 rounded-control bg-fg/[0.05] px-3 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.08] hover:text-fg",
                    FOCUS_RING,
                  )}
                >
                  <Icon icon={FolderOpen} className="h-4 w-4" />
                  {t("mods.nexus.download.openFolder")}
                </button>
              </div>
            </div>
          </div>
        </aside>

        <section
          ref={containerRef}
          data-nexus-embed="body"
          className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-canvas"
        >
          {(loading || !url) && (
            <div className="flex h-full items-center justify-center text-sm text-fg-tertiary">
              {t("mods.nexus.download.loadingPage")}
            </div>
          )}
          {error && (
            <div className="absolute inset-x-0 top-0 z-10 border-b border-danger/20 bg-danger-soft px-6 py-3 text-sm text-danger">
              {error}
            </div>
          )}
          {job && (
            <DownloadMask
              job={job}
              onRetry={() => void retry()}
              onBack={() => navigate(`/mods/${id}`, { replace: true })}
            />
          )}
        </section>
      </div>
    </div>
  );
}

function StepRailItem({
  index,
  tone,
  title,
  badge,
  children,
  last = false,
}: {
  index: number;
  tone: StepTone;
  title: string;
  badge?: ReactNode;
  children: ReactNode;
  last?: boolean;
}) {
  return (
    <li className="flex gap-3">
      <div className="flex flex-col items-center">
        <span
          className={cn(
            "flex h-6 w-6 shrink-0 items-center justify-center rounded-pill text-xs font-semibold tabular-nums",
            STEP_TONE[tone],
          )}
        >
          {tone === "done" ? (
            <Icon icon={Check} className="h-3.5 w-3.5" />
          ) : tone === "error" ? (
            <Icon icon={CircleAlert} className="h-3.5 w-3.5" />
          ) : (
            index
          )}
        </span>
        {!last && (
          <span
            aria-hidden="true"
            className={cn("my-1 w-px flex-1", tone === "done" ? "bg-ok/40" : "bg-line")}
          />
        )}
      </div>
      <div className={cn("min-w-0 flex-1", !last && "pb-4")}>
        <div className="flex min-h-6 flex-wrap items-center gap-2">
          <h3 className={cn("text-sm font-medium", tone === "pending" ? "text-fg-secondary" : "text-fg")}>
            {title}
          </h3>
          {badge}
        </div>
        <p className="mt-1 text-xs leading-5 text-fg-tertiary">{children}</p>
      </div>
    </li>
  );
}

function DownloadMask({
  job,
  onRetry,
  onBack,
}: {
  job: DownloadItem;
  onRetry: () => void;
  onBack: () => void;
}) {
  const { t } = useI18n();
  const downloading = job.state === "downloading";
  const completed = job.state === "completed";
  const failed = job.state === "failed" || job.state === "cancelled";
  const percent = job.total > 0 ? Math.min(100, Math.round((job.received / job.total) * 100)) : null;
  const sizeText = formatBytes(job.received);
  const errorText = failed
    ? job.state === "cancelled"
      ? t("mods.nexus.download.maskCancelled")
      : resolveNexusError(new Error(job.error ?? "nexus-download-interrupted"), t)
    : "";

  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 z-20 flex items-center justify-center bg-canvas px-6 py-6"
    >
      <div className="flex w-full max-w-[400px] flex-col items-center rounded-surface bg-elevated px-6 py-6 text-center shadow-media">
        <span
          className={cn(
            "flex h-12 w-12 items-center justify-center rounded-pill",
            completed
              ? "bg-ok-soft text-ok"
              : failed
                ? "bg-danger-soft text-danger"
                : "bg-primary/10 text-primary",
          )}
        >
          <Icon
            icon={completed ? CircleCheck : failed ? CircleAlert : Download}
            className="h-5 w-5"
          />
        </span>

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

        {downloading && (
          <>
            <div className="mt-4 h-1 w-full overflow-hidden rounded-pill bg-fg/[0.08]">
              <div
                className={cn(
                  "h-full rounded-pill bg-primary",
                  percent === null ? "w-1/3 animate-pulse" : "transition-[width] duration-200 ease-out",
                )}
                style={percent === null ? undefined : { width: `${Math.max(2, percent)}%` }}
              />
            </div>
            <p className="mt-2 text-xs tabular-nums text-fg-tertiary">
              {job.total > 0 ? `${sizeText} / ${formatBytes(job.total)} · ${percent}%` : sizeText}
            </p>
            <p className="mt-3 text-xs leading-5 text-fg-tertiary">
              {t("mods.nexus.download.maskDownloadingHint")}
            </p>
          </>
        )}

        {completed && (
          <p className="mt-2 text-xs leading-5 text-fg-tertiary">
            {t("mods.nexus.download.maskCompletedHint")}
          </p>
        )}

        {failed && (
          <>
            <p className="mt-2 text-sm leading-6 text-fg-secondary">{errorText}</p>
            <p className="mt-1 text-xs leading-5 text-fg-tertiary">
              {t("mods.nexus.download.maskFailedHint")}
            </p>
            <div className="mt-4 flex w-full flex-col gap-2">
              <button
                type="button"
                onClick={onRetry}
                className={cn(
                  "inline-flex h-9 w-full items-center justify-center gap-2 rounded-control bg-primary px-4 text-xs font-medium text-white transition-colors duration-150 hover:bg-primary-hover",
                  FOCUS_RING,
                )}
              >
                <Icon icon={RefreshCw} className="h-4 w-4" />
                {t("mods.nexus.download.retry")}
              </button>
              <button
                type="button"
                onClick={onBack}
                className={cn(
                  "inline-flex h-9 w-full items-center justify-center rounded-control px-4 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg",
                  FOCUS_RING,
                )}
              >
                {t("mods.nexus.download.backToMod")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}