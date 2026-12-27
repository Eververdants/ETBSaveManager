import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { invoke } from "@tauri-apps/api/core";
import { ArrowUpRight, Folder, FolderOpen, Trash2 } from "lucide-react";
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

type ActiveAction =
  | { kind: "install-ue4ss"; channel: Ue4ssChannel }
  | { kind: "uninstall-ue4ss" }
  | { kind: "install-nsu" }
  | { kind: "uninstall-nsu" }
  | { kind: "toggle-nsu" };

interface RowProgress {
  target: "ue4ss" | "nsu";
  phase: string;
  percent: number;
}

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

export default function Mods() {
  const { t, te } = useI18n();
  const [gameRoot, setGameRoot] = useState(() => String(storageService.getItem<string>(GAME_ROOT_KEY) || ""));
  const [pathValid, setPathValid] = useState<boolean | null>(null);
  const [pathReason, setPathReason] = useState("");
  const [status, setStatus] = useState<ModsStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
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
    fn: (root: string) => Promise<void>,
  ): Promise<boolean> => {
    if (busyRef.current) return false;
    const root = gameRoot;
    busyRef.current = true;
    progressTargetRef.current = progressTarget;
    setActiveAction(action);
    if (progressTarget) setProgress({ target: progressTarget, phase: "resolve", percent: 0 });
    try {
      await fn(root);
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

  const installUe4ss = (channel: Ue4ssChannel) => {
    if (pathValid !== true) return;
    void runAction({ kind: "install-ue4ss", channel }, "ue4ss", async (root) => {
      const result = await modService.installUe4ss(root, channel);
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
    if (pathValid !== true || !status?.ue4ss_installed) return;
    void runAction({ kind: "install-nsu" }, "nsu", async (root) => {
      const result = await modService.installNsu(root);
      notify.success(t("mods.toast.nsuInstalled", { version: result.version }));
    });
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

  const renderProgress = (target: RowProgress["target"], label: string) => {
    if (progress?.target !== target) return null;
    const percent = Math.min(100, Math.max(0, progress.percent));
    const phaseKey = `mods.progress.${progress.phase || "download"}`;
    const phase = te(phaseKey) ? t(phaseKey) : progress.phase;
    return (
      <div className="mt-3 pl-14" aria-live="polite">
        <div className="flex items-center justify-between gap-4 text-xs text-fg-secondary">
          <span className="truncate">
            {label} · {phase}
          </span>
          <span className="shrink-0 tabular-nums">{Math.round(percent)}%</span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-pill bg-surface-2">
          <div
            className="h-full rounded-pill bg-primary transition-[width] duration-200"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    );
  };

  const canInstall = Boolean(gameRoot) && pathValid === true && !busy && !statusLoading;
  const canInstallNsu = canInstall && Boolean(status?.ue4ss_installed);
  const ue4ssVersion = formatModVersion(status?.ue4ss_version);
  const ue4ssChannel =
    status?.ue4ss_channel === "recommended"
      ? t("mods.ue4ss.channelRecommended")
      : status?.ue4ss_channel === "latest"
        ? t("mods.ue4ss.channelLatest")
        : null;
  const ue4ssMeta = !status?.ue4ss_installed
    ? ""
    : status.ue4ss_managed
      ? [ue4ssVersion, ue4ssChannel].filter(Boolean).join(" · ") || t("mods.status.installed")
      : t("mods.status.detectedUnmanaged");
  const nsuMeta = status?.nsu_installed
    ? [formatModVersion(status.nsu_version), !status.nsu_enabled && t("mods.status.installedDisabled")]
        .filter(Boolean)
        .join(" · ")
    : "";

  const pathErrorKey = GAME_PATH_REASON_KEYS[pathReason];
  const pathErrorText =
    pathValid === false ? (pathErrorKey ? t(pathErrorKey) : pathReason || t("mods.errors.invalidGameRoot")) : "";

  const secondaryButton =
    "inline-flex h-8 items-center justify-center gap-1 rounded-control bg-fg/[0.06] px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.1] disabled:opacity-40";
  const primaryButton =
    "inline-flex h-8 items-center justify-center rounded-control bg-primary px-3 text-xs font-medium text-white transition-colors duration-150 hover:bg-primary-hover disabled:opacity-40";
  const dangerButton =
    "inline-flex h-8 items-center justify-center rounded-control px-3 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:bg-danger-soft hover:text-danger disabled:opacity-40";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col px-6 py-8">
      <h1 className="sr-only">{t("sidebar.mods")}</h1>

      <div className="rounded-surface border border-line bg-surface shadow-card">
        <section className="flex flex-wrap items-center gap-4 border-b border-line p-4">
          <div className="flex min-w-0 flex-1 basis-64 items-center gap-4">
            <span
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-control",
                pathValid === false ? "bg-danger-soft text-danger" : "bg-fg/[0.05] text-fg-secondary",
              )}
            >
              <Icon icon={Folder} className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-medium text-fg-secondary">{t("mods.gamePath.title")}</h2>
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
              {pathErrorText && <p className="mt-2 text-xs leading-4 text-danger">{pathErrorText}</p>}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {gameRoot && pathValid === true && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void openWin64Folder()}
                title={t("mods.gamePath.openFolder")}
                aria-label={t("mods.gamePath.openFolder")}
                className="flex h-8 w-8 items-center justify-center rounded-control text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg disabled:opacity-40"
              >
                <Icon icon={FolderOpen} className="h-4 w-4" />
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => void pickGameFolder()} className={secondaryButton}>
              {t("mods.gamePath.choose")}
            </button>
          </div>
        </section>

        <div className="divide-y divide-line">
          <article className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 flex-1 basis-64 items-center gap-4">
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-line bg-canvas font-mono text-xs font-semibold tracking-tight text-fg">
                  UE
                  <span
                    className={cn(
                      "absolute -right-1 -bottom-1 h-3 w-3 rounded-full border-2 border-surface",
                      status?.ue4ss_installed ? "bg-ok" : "bg-fg/20",
                    )}
                    aria-hidden="true"
                  />
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="text-sm font-semibold text-fg">UE4SS</h2>
                  {ue4ssMeta && <span className="text-xs text-fg-tertiary">{ue4ssMeta}</span>}
                  <button
                    type="button"
                    onClick={() => void openReleases(UE4SS_RELEASES_URL)}
                    className="inline-flex h-8 items-center gap-1 rounded-control px-2 text-xs text-fg-tertiary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
                  >
                    GitHub
                    <Icon icon={ArrowUpRight} className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!status?.ue4ss_installed ? (
                  <>
                    <button
                      type="button"
                      disabled={!canInstall}
                      onClick={() => installUe4ss("recommended")}
                      className={primaryButton}
                    >
                      {t("mods.ue4ss.installRecommended")}
                    </button>
                    <button
                      type="button"
                      disabled={!canInstall}
                      onClick={() => installUe4ss("latest")}
                      className={secondaryButton}
                    >
                      {t("mods.ue4ss.installLatest")}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmTarget("ue4ss")}
                    className={dangerButton}
                  >
                    {t("mods.common.uninstall")}
                  </button>
                )}
              </div>
            </div>
            <p className="mt-3 pl-14 text-xs leading-5 text-fg-secondary">{t("mods.ue4ss.desc")}</p>
            {renderProgress("ue4ss", "UE4SS")}
          </article>

          <article className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 flex-1 basis-64 items-center gap-4">
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-line bg-canvas font-mono text-xs font-semibold tracking-tight text-fg">
                  NS
                  <span
                    className={cn(
                      "absolute -right-1 -bottom-1 h-3 w-3 rounded-full border-2 border-surface",
                      status?.nsu_installed ? (status.nsu_enabled ? "bg-ok" : "bg-warn") : "bg-fg/20",
                    )}
                    aria-hidden="true"
                  />
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="text-sm font-semibold text-fg">{t("mods.nsu.name")}</h2>
                  {nsuMeta && <span className="text-xs text-fg-tertiary">{nsuMeta}</span>}
                  <button
                    type="button"
                    onClick={() => void openReleases(NSU_RELEASES_URL)}
                    className="inline-flex h-8 items-center gap-1 rounded-control px-2 text-xs text-fg-tertiary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
                  >
                    GitHub
                    <Icon icon={ArrowUpRight} className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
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
                      className="flex h-8 w-8 items-center justify-center rounded-control text-fg-tertiary transition-colors duration-150 hover:bg-danger-soft hover:text-danger disabled:opacity-40"
                    >
                      <Icon icon={Trash2} className="h-4 w-4" />
                    </button>
                  </>
                ) : (
                  <>
                    {gameRoot && pathValid === true && !status?.ue4ss_installed && (
                      <span className="text-xs text-fg-tertiary">{t("mods.nsu.requiresUe4ss")}</span>
                    )}
                    <button type="button" disabled={!canInstallNsu} onClick={installNsu} className={primaryButton}>
                      {t("mods.common.install")}
                    </button>
                  </>
                )}
              </div>
            </div>
            <p className="mt-3 pl-14 text-xs leading-5 text-fg-secondary">{t("mods.nsu.desc")}</p>
            {renderProgress("nsu", t("mods.nsu.name"))}
          </article>
        </div>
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
