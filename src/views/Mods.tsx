import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { invoke } from "@tauri-apps/api/core";
import { ArrowUpRight, Download, Folder, FolderOpen, LoaderCircle, Trash2 } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import storageService from "@/services/storageService";
import modService, {
  GAME_ROOT_KEY,
  type ModInstallProgress,
  type ModsStatus,
  type Ue4ssChannel,
} from "@/services/modService";
import { GAME_PATH_REASON_KEYS, formatModVersion, resolveModErrorMessage } from "@/utils/modsUi";
import { cn } from "@/lib/utils";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import Icon from "@/components/ui/Icon";

const UE4SS_RELEASES_URL = "https://github.com/EscapeTheBackroomsCommunity/UE4SS/releases";
const NSU_RELEASES_URL = "https://github.com/Eververdants/NightmareSaveUnlocker/releases";

const COVER_GRADIENT =
  "linear-gradient(180deg, rgba(10,12,16,0.12) 0%, rgba(10,12,16,0.38) 42%, rgba(10,12,16,0.88) 100%)";

type ActiveAction =
  | { kind: "install-ue4ss"; channel: Ue4ssChannel }
  | { kind: "uninstall-ue4ss" }
  | { kind: "install-nsu" }
  | { kind: "install-bundle" }
  | { kind: "uninstall-nsu" }
  | { kind: "toggle-nsu" };

interface RowProgress {
  target: "ue4ss" | "nsu";
  phase: string;
  percent: number;
}

type StatusTone = "ok" | "warn" | "info" | "neutral";

const TONE_DOT: Record<StatusTone, string> = {
  ok: "bg-emerald-400",
  warn: "bg-amber-400",
  info: "bg-sky-400",
  neutral: "bg-white/40",
};

function Switch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-pill transition-colors duration-200 disabled:opacity-50",
        checked ? "bg-primary" : "border border-line bg-surface-2",
      )}
    >
      <span
        className={cn(
          "pointer-events-none absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200",
          checked && "translate-x-5",
        )}
      />
    </button>
  );
}

/** Track 12px radius = 4px inset + 8px option radius; 40px outer height matches CTA. */
function ChannelTrack({
  value,
  disabled,
  onChange,
}: {
  value: Ue4ssChannel;
  disabled?: boolean;
  onChange: (channel: Ue4ssChannel) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="relative inline-flex shrink-0 rounded-group bg-fg/[0.06] p-1" role="group" aria-label="UE4SS">
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1 left-1 h-8 w-20 rounded-control bg-elevated shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]",
          value === "recommended" ? "translate-x-0" : "translate-x-20",
        )}
      />
      {(["recommended", "latest"] as const).map((channel) => (
        <button
          key={channel}
          type="button"
          disabled={disabled}
          aria-pressed={value === channel}
          onClick={() => onChange(channel)}
          className={cn(
            "relative z-10 h-8 w-20 rounded-control text-xs font-medium transition-colors duration-150 disabled:cursor-default",
            value === channel ? "text-fg" : "text-fg-secondary hover:text-fg",
          )}
        >
          {channel === "recommended" ? t("mods.ue4ss.channelRecommended") : t("mods.ue4ss.channelLatest")}
        </button>
      ))}
    </div>
  );
}

function InlineProgress({ progress, label }: { progress: RowProgress | null; label: string }) {
  const { t, te } = useI18n();
  const [last, setLast] = useState<RowProgress | null>(progress);
  if (progress && progress !== last) setLast(progress);
  const shown = progress ?? last;

  const phaseKey = shown ? `mods.progress.${shown.phase || "download"}` : "";
  const phaseText = shown ? (te(phaseKey) ? t(phaseKey) : shown.phase) : "";
  const percent = shown ? Math.min(100, Math.max(0, shown.percent)) : 0;
  const resolving = Boolean(shown && shown.phase === "resolve" && shown.percent === 0);

  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]",
        progress ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
      )}
      aria-live="polite"
    >
      <div className="min-h-0 overflow-hidden">
        {shown && (
          <div className="pt-4">
            <div className="flex items-center justify-between gap-4 text-xs text-fg-secondary">
              <span className="truncate">
                {label} · {phaseText}
              </span>
              <span className="shrink-0 tabular-nums">{Math.round(percent)}%</span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-pill bg-surface-2">
              {resolving ? (
                <div className="h-full w-1/3 animate-pulse rounded-pill bg-primary" />
              ) : (
                <div
                  className="h-full rounded-pill bg-primary transition-[width] duration-200"
                  style={{ width: `${percent}%` }}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ModCard({
  cover,
  coverFilter,
  title,
  statusText,
  statusTone,
  metaText,
  description,
  progress,
  onOpenGithub,
  children,
}: {
  cover: string;
  coverFilter?: string;
  title: string;
  statusText: string;
  statusTone: StatusTone;
  metaText?: string;
  description: string;
  progress: RowProgress | null;
  onOpenGithub: () => void;
  children: ReactNode;
}) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-surface border border-line bg-surface shadow-card transition-[box-shadow,border-color] duration-200 hover:border-line-strong hover:shadow-card-hover">
      <div className="relative h-44 shrink-0 overflow-hidden bg-surface-2">
        <img
          src={cover}
          alt=""
          className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out motion-safe:group-hover:scale-105"
          style={coverFilter ? { filter: coverFilter } : undefined}
        />
        <div className="pointer-events-none absolute inset-0" style={{ background: COVER_GRADIENT }} />

        <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 p-4">
          <span className="inline-flex items-center gap-2 rounded-pill bg-black/45 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
            <span className={cn("h-2 w-2 rounded-full", TONE_DOT[statusTone])} />
            {statusText}
          </span>
          <button
            type="button"
            onClick={onOpenGithub}
            title="GitHub"
            aria-label={`${title} GitHub`}
            className="flex h-8 w-8 items-center justify-center rounded-control bg-black/35 text-white/80 backdrop-blur-md transition-colors duration-150 hover:bg-black/60 hover:text-white"
          >
            <Icon icon={ArrowUpRight} className="h-4 w-4" />
          </button>
        </div>

        <div className="absolute inset-x-0 bottom-0 p-4">
          <h2 className="text-[22px] leading-7 font-bold tracking-tight text-white">{title}</h2>
          <p className="mt-1 h-4 text-xs leading-4 font-medium text-white/75">{metaText || ""}</p>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <p className="text-sm leading-6 text-fg-secondary">{description}</p>
        <InlineProgress progress={progress} label={title} />
        {children}
      </div>
    </article>
  );
}

export default function Mods() {
  const { t } = useI18n();
  const [gameRoot, setGameRoot] = useState(() => String(storageService.getItem<string>(GAME_ROOT_KEY) || ""));
  const [pathValid, setPathValid] = useState<boolean | null>(null);
  const [pathReason, setPathReason] = useState("");
  const [status, setStatus] = useState<ModsStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [channelChoice, setChannelChoice] = useState<Ue4ssChannel>("recommended");
  const [activeAction, setActiveAction] = useState<ActiveAction | null>(null);
  const [progress, setProgress] = useState<RowProgress | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<"ue4ss" | "nsu" | null>(null);
  const busyRef = useRef(false);
  const progressTargetRef = useRef<RowProgress["target"] | null>(null);

  const busy = activeAction !== null;
  const errorText = useCallback((err: unknown) => resolveModErrorMessage(err, t), [t]);

  const refreshStatus = useCallback(async (root: string) => {
    if (!root) {
      setStatus(null);
      setStatusLoading(false);
      return;
    }
    setStatusLoading(true);
    try {
      setStatus(await modService.getModsStatus(root));
    } catch (err) {
      console.warn("Failed to read mods status:", err);
      setStatus(null);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const commitValidPath = useCallback(
    async (root: string, announce: boolean) => {
      setGameRoot(root);
      setPathValid(true);
      setPathReason("");
      storageService.setItem(GAME_ROOT_KEY, root);
      if (announce) notify.success(t("mods.gamePath.saved"));
      await refreshStatus(root);
    },
    [refreshStatus, t],
  );

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    listen<ModInstallProgress>("mod-install-progress", (event) => {
      const payload = event.payload;
      if (disposed || progressTargetRef.current !== payload.mod_name) return;
      setProgress({ target: payload.mod_name, phase: payload.phase, percent: payload.percent });
    })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => {
        /* not running under Tauri */
      });

    const init = async () => {
      if (gameRoot) {
        try {
          const info = await modService.validateGamePath(gameRoot);
          if (disposed) return;
          if (info.valid) {
            await commitValidPath(info.canonical_root || gameRoot, false);
          } else {
            setPathValid(false);
            setPathReason(info.reason);
          }
        } catch (err) {
          if (!disposed) {
            setPathValid(false);
            console.warn("validateGamePath failed:", err);
          }
        }
        return;
      }

      try {
        const detected = await modService.detectGamePath();
        if (!disposed && detected) {
          await commitValidPath(detected, false);
        }
      } catch {
        /* auto-detection is best-effort */
      }
    };

    void init();
    return () => {
      disposed = true;
      unlisten?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickGameFolder = async () => {
    try {
      const selected = await openFileDialog({ directory: true, multiple: false });
      if (typeof selected !== "string") return;
      const info = await modService.validateGamePath(selected);
      if (!info.valid) {
        const key = GAME_PATH_REASON_KEYS[info.reason];
        notify.error(key ? t(key) : t("mods.errors.invalidGameRoot"));
        return;
      }
      await commitValidPath(info.canonical_root || selected, true);
    } catch (err) {
      notify.error(errorText(err));
    }
  };

  const openWin64Folder = async () => {
    if (!gameRoot || pathValid !== true) return;
    try {
      await invoke("open_mods_folder", { gameRoot });
    } catch (err) {
      notify.error(errorText(err));
    }
  };

  const openReleases = async (url: string) => {
    try {
      await openUrl(url);
    } catch (err) {
      notify.error(errorText(err));
    }
  };

  const runAction = async (
    action: ActiveAction,
    progressTarget: RowProgress["target"] | null,
    fn: (root: string, setStage: (target: RowProgress["target"]) => void) => Promise<void>,
  ): Promise<boolean> => {
    if (busyRef.current) return false;
    const root = gameRoot;
    busyRef.current = true;
    setActiveAction(action);

    const setStage = (target: RowProgress["target"]) => {
      progressTargetRef.current = target;
      setProgress({ target, phase: "resolve", percent: 0 });
    };

    if (progressTarget) setStage(progressTarget);

    try {
      await fn(root, setStage);
      return true;
    } catch (err) {
      notify.error(errorText(err));
      return false;
    } finally {
      progressTargetRef.current = null;
      setProgress(null);
      setActiveAction(null);
      busyRef.current = false;
      await refreshStatus(root);
    }
  };

  const installUe4ss = () => {
    if (pathValid !== true) return;
    void runAction({ kind: "install-ue4ss", channel: channelChoice }, "ue4ss", async (root) => {
      const result = await modService.installUe4ss(root, channelChoice);
      notify.success(t("mods.toast.ue4ssInstalled", { version: result.version }));
    });
  };

  const uninstallUe4ss = async () => {
    const ok = await runAction({ kind: "uninstall-ue4ss" }, null, async (root) => {
      const report = await modService.uninstallUe4ss(root);
      if (report.removed_dependent_mods.length > 0) {
        notify.warning(t("mods.toast.ue4ssUninstalledWithDeps", { mods: report.removed_dependent_mods.join(", ") }));
      } else {
        notify.success(t("mods.toast.ue4ssUninstalled"));
      }
    });
    if (ok) setConfirmTarget(null);
  };

  const installNsu = () => {
    if (pathValid !== true || busy || statusLoading) return;
    const needUe4ss = !status?.ue4ss_installed;
    void runAction(
      { kind: needUe4ss ? "install-bundle" : "install-nsu" },
      needUe4ss ? "ue4ss" : "nsu",
      async (root, setStage) => {
        if (needUe4ss) {
          await modService.installUe4ss(root, channelChoice);
          setStage("nsu");
        }
        const result = await modService.installNsu(root);
        notify.success(t("mods.toast.nsuInstalled", { version: result.version }));
      },
    );
  };

  const uninstallNsu = async () => {
    const ok = await runAction({ kind: "uninstall-nsu" }, null, async (root) => {
      await modService.uninstallNsu(root);
      notify.success(t("mods.toast.nsuUninstalled"));
    });
    if (ok) setConfirmTarget(null);
  };

  const toggleNsu = () => {
    if (!status?.nsu_installed) return;
    const next = !status.nsu_enabled;
    void runAction({ kind: "toggle-nsu" }, null, async (root) => {
      await modService.setNsuEnabled(root, next);
      notify.success(t(next ? "mods.toast.nsuEnabledOn" : "mods.toast.nsuEnabledOff"));
    });
  };

  const canInstall = Boolean(gameRoot) && pathValid === true && !busy && !statusLoading;
  const ue4ssMeta = status?.ue4ss_installed
    ? status.ue4ss_managed
      ? [
          formatModVersion(status.ue4ss_version),
          status.ue4ss_channel === "latest"
            ? t("mods.ue4ss.channelLatest")
            : status.ue4ss_channel === "recommended"
              ? t("mods.ue4ss.channelRecommended")
              : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : ""
    : "";
  const nsuMeta = status?.nsu_installed ? (formatModVersion(status.nsu_version) ?? "") : "";
  const chosenChannelLabel =
    channelChoice === "recommended" ? t("mods.ue4ss.channelRecommended") : t("mods.ue4ss.channelLatest");

  const pathErrorKey = GAME_PATH_REASON_KEYS[pathReason];
  const pathErrorText =
    pathValid === false ? (pathErrorKey ? t(pathErrorKey) : pathReason || t("mods.errors.invalidGameRoot")) : "";

  const primaryCta =
    "inline-flex h-10 items-center justify-center gap-2 rounded-control bg-primary px-4 text-sm font-medium text-white transition-[background-color,scale] duration-150 hover:bg-primary-hover active:scale-[0.98] disabled:opacity-40";
  const quietDangerCta =
    "inline-flex h-10 items-center justify-center gap-2 rounded-control px-3 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:bg-danger-soft hover:text-danger disabled:opacity-40";
  const secondaryButton =
    "inline-flex h-10 items-center justify-center gap-2 rounded-control bg-fg/[0.06] px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.1] disabled:opacity-40";

  const ue4ssStatusText = !status?.ue4ss_installed
    ? t("mods.status.notInstalled")
    : status.ue4ss_managed
      ? t("mods.status.installed")
      : t("mods.status.detectedUnmanaged");
  const ue4ssStatusTone: StatusTone = status?.ue4ss_installed ? (status.ue4ss_managed ? "ok" : "info") : "neutral";
  const nsuStatusText = !status?.nsu_installed
    ? t("mods.status.notInstalled")
    : status.nsu_enabled
      ? t("mods.status.enabled")
      : t("mods.status.installedDisabled");
  const nsuStatusTone: StatusTone = !status?.nsu_installed ? "neutral" : status.nsu_enabled ? "ok" : "warn";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-6 py-8">
      <h1 className="sr-only">{t("sidebar.mods")}</h1>

      <section className="flex flex-wrap items-center gap-4 rounded-surface border border-line bg-surface p-4 shadow-card">
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
          <span
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-control",
              pathValid === false ? "bg-danger-soft text-danger" : "bg-primary/10 text-primary",
            )}
          >
            <Icon icon={Folder} className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-semibold text-fg-secondary">{t("mods.gamePath.title")}</h2>
              {pathValid !== null && (
                <span className={cn("h-2 w-2 rounded-full", pathValid ? "bg-ok" : "bg-danger")} aria-hidden="true" />
              )}
            </div>
            <p
              className={cn(
                "mt-1 truncate font-mono text-xs leading-4",
                gameRoot && pathValid !== false ? "text-fg" : "text-fg-tertiary",
              )}
              title={gameRoot || undefined}
            >
              {gameRoot || t("mods.gamePath.notSet")}
            </p>
            {pathErrorText && <p className="mt-1 text-xs leading-4 text-danger">{pathErrorText}</p>}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {gameRoot && pathValid === true && (
            <button type="button" disabled={busy} onClick={() => void openWin64Folder()} className={secondaryButton}>
              <Icon icon={FolderOpen} className="h-4 w-4" />
              {t("mods.gamePath.openFolder")}
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => void pickGameFolder()} className={secondaryButton}>
            {t("mods.gamePath.choose")}
          </button>
        </div>
      </section>

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))" }}>
        <ModCard
          cover="/images/ETB/LightsOut.webp"
          coverFilter="saturate(0.35) contrast(1.05)"
          title="UE4SS"
          statusText={ue4ssStatusText}
          statusTone={ue4ssStatusTone}
          metaText={ue4ssMeta}
          description={t("mods.ue4ss.desc")}
          progress={progress?.target === "ue4ss" ? progress : null}
          onOpenGithub={() => void openReleases(UE4SS_RELEASES_URL)}
        >
          <div
            className={cn(
              "mt-auto flex flex-wrap items-center gap-3 pt-4",
              status?.ue4ss_installed ? "justify-end" : "justify-between",
            )}
          >
            {!status?.ue4ss_installed ? (
              <>
                <ChannelTrack value={channelChoice} disabled={!canInstall} onChange={setChannelChoice} />
                <button type="button" disabled={!canInstall} onClick={installUe4ss} className={primaryCta}>
                  <Icon
                    icon={activeAction?.kind === "install-ue4ss" ? LoaderCircle : Download}
                    className="h-4 w-4"
                    spin={activeAction?.kind === "install-ue4ss"}
                  />
                  {t("mods.common.install")}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmTarget("ue4ss")}
                className={quietDangerCta}
              >
                <Icon icon={Trash2} className="h-4 w-4" />
                {t("mods.common.uninstall")}
              </button>
            )}
          </div>
        </ModCard>

        <ModCard
          cover="/images/ETB/LevelRun.webp"
          title={t("mods.nsu.name")}
          statusText={nsuStatusText}
          statusTone={nsuStatusTone}
          metaText={nsuMeta}
          description={t("mods.nsu.desc")}
          progress={progress?.target === "nsu" ? progress : null}
          onOpenGithub={() => void openReleases(NSU_RELEASES_URL)}
        >
          <div
            className={cn(
              "mt-auto flex flex-wrap items-center gap-4 pt-4",
              status?.nsu_installed || status?.ue4ss_installed ? "justify-end" : "justify-between",
            )}
          >
            {status?.nsu_installed ? (
              <>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-fg-secondary">{t("mods.nsu.enabled")}</span>
                  <Switch
                    checked={Boolean(status.nsu_enabled)}
                    disabled={busy}
                    label={t("mods.nsu.enabled")}
                    onChange={toggleNsu}
                  />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmTarget("nsu")}
                  title={t("mods.common.uninstall")}
                  aria-label={t("mods.common.uninstall")}
                  className="flex h-10 w-10 items-center justify-center rounded-control text-fg-secondary transition-colors duration-150 hover:bg-danger-soft hover:text-danger disabled:opacity-40"
                >
                  <Icon icon={Trash2} className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                {!status?.ue4ss_installed && (
                  <span className="text-xs text-fg-secondary">
                    {t("mods.nsu.bundleIncludes", { channel: chosenChannelLabel })}
                  </span>
                )}
                <button type="button" disabled={!canInstall} onClick={installNsu} className={primaryCta}>
                  <Icon
                    icon={
                      activeAction?.kind === "install-nsu" || activeAction?.kind === "install-bundle"
                        ? LoaderCircle
                        : Download
                    }
                    className="h-4 w-4"
                    spin={activeAction?.kind === "install-nsu" || activeAction?.kind === "install-bundle"}
                  />
                  {status?.ue4ss_installed ? t("mods.common.install") : t("mods.common.installBundle")}
                </button>
              </>
            )}
          </div>
        </ModCard>
      </div>

      <ConfirmModal
        show={confirmTarget !== null}
        type="danger"
        title={confirmTarget === "nsu" ? t("mods.nsu.uninstallTitle") : t("mods.ue4ss.uninstallTitle")}
        message={confirmTarget === "nsu" ? t("mods.nsu.uninstallMessage") : t("mods.ue4ss.uninstallMessage")}
        description={
          confirmTarget === "ue4ss"
            ? status && status.dependent_mods.length > 0
              ? `${t("mods.ue4ss.uninstallDependentsPrefix")} ${status.dependent_mods.join(", ")}`
              : t("mods.ue4ss.uninstallNoDependents")
            : undefined
        }
        confirmText={t("mods.common.uninstall")}
        cancelText={t("common.cancel")}
        loading={busy}
        onConfirm={() => {
          if (confirmTarget === "nsu") void uninstallNsu();
          else if (confirmTarget === "ue4ss") void uninstallUe4ss();
        }}
        onCancel={() => {
          if (!busy) setConfirmTarget(null);
        }}
      />
    </div>
  );
}
