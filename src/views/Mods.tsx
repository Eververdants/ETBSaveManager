import { useCallback, useEffect, useRef, useState } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { Puzzle } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import storageService from "@/services/storageService";
import modService, {
  GAME_ROOT_KEY,
  type ModInstallProgress,
  type ModsStatus,
  type Ue4ssChannel,
} from "@/services/modService";
import { cn } from "@/lib/utils";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import Icon from "@/components/ui/Icon";

const PATH_ERROR_KEYS: Record<string, string> = {
  not_found: "mods.gamePath.invalidPathNotFound",
  not_game_root: "mods.gamePath.invalidNotGameRoot",
};

export default function Mods() {
  const { t, te } = useI18n();
  const [gameRoot, setGameRoot] = useState(() => String(storageService.getItem<string>(GAME_ROOT_KEY) || ""));
  const [pathValid, setPathValid] = useState<boolean | null>(null);
  const [pathReason, setPathReason] = useState("");
  const [status, setStatus] = useState<ModsStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ visible: boolean; percent: number; phase: string; mod: string }>({
    visible: false,
    percent: 0,
    phase: "",
    mod: "",
  });
  const [confirmUe4ss, setConfirmUe4ss] = useState(false);
  const [confirmNsu, setConfirmNsu] = useState(false);
  const unlistenRef = useRef<UnlistenFn | null>(null);

  const errorText = useCallback(
    (err: unknown): string => {
      const msg = err instanceof Error ? err.message : typeof err === "string" ? err : JSON.stringify(err);
      if (/denied|permission|占用|access/i.test(msg)) return t("mods.errors.permissionDenied");
      if (/network|fetch|request|dns/i.test(msg)) return t("mods.errors.network", { error: msg });
      return msg;
    },
    [t],
  );

  const refreshStatus = useCallback(
    async (root = gameRoot) => {
      if (!root) {
        setStatus(null);
        return;
      }
      try {
        const info = await modService.getModsStatus(root);
        setStatus(info);
      } catch (err) {
        console.warn("Failed to read mods status:", err);
        setStatus(null);
      }
    },
    [gameRoot],
  );

  const validateAndSave = useCallback(
    async (path: string, announce = true) => {
      if (!path) return false;
      try {
        const info = await modService.validateGamePath(path);
        setPathValid(info.valid);
        setPathReason(info.valid ? "" : info.reason);
        if (info.valid) {
          const root = info.canonical_root || path;
          setGameRoot(root);
          storageService.setItem(GAME_ROOT_KEY, root);
          if (announce) notify.success(t("mods.gamePath.saved"));
          await refreshStatus(root);
          return true;
        }
      } catch (err) {
        setPathValid(false);
        console.warn("validateGamePath failed:", err);
      }
      return false;
    },
    [refreshStatus, t],
  );

  useEffect(() => {
    let disposed = false;
    const init = async () => {
      if (unlistenRef.current === null) {
        try {
          unlistenRef.current = await listen<ModInstallProgress>("mod-install-progress", (event) => {
            if (disposed) return;
            const payload = event.payload;
            setProgress({
              visible: payload.phase !== "done",
              percent: payload.percent,
              phase: payload.phase,
              mod: payload.mod_name,
            });
          });
        } catch {
          /* not running under Tauri */
        }
      }
      if (gameRoot) {
        await validateAndSave(gameRoot, false);
        return;
      }
      try {
        const detected = await modService.detectGamePath();
        if (detected) {
          setGameRoot(detected);
          storageService.setItem(GAME_ROOT_KEY, detected);
          notify.info(t("mods.gamePath.detected"));
          await validateAndSave(detected, false);
        }
      } catch {
        /* ignore */
      }
    };
    void init();
    return () => {
      disposed = true;
      if (unlistenRef.current) {
        unlistenRef.current();
        unlistenRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickGameFolder = async () => {
    const selected = await openFileDialog({ directory: true, multiple: false });
    if (typeof selected !== "string") return;
    const ok = await validateAndSave(selected, true);
    if (!ok) notify.error(t("mods.errors.invalidGameRoot"));
  };

  const openWin64Folder = async () => {
    if (!gameRoot) return;
    try {
      await invoke("open_mods_folder", { gameRoot });
    } catch (err) {
      notify.error(errorText(err));
    }
  };

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      notify.error(errorText(err));
    } finally {
      setBusy(false);
      await refreshStatus();
    }
  };

  const installUe4ss = (channel: Ue4ssChannel) => {
    if (!gameRoot || pathValid !== true) return;
    setProgress({ visible: true, percent: 0, phase: "resolve", mod: "ue4ss" });
    void runAction(async () => {
      const result = await modService.installUe4ss(gameRoot, channel);
      setProgress((p) => ({ ...p, visible: false }));
      notify.success(t("mods.toast.ue4ssInstalled", { version: result.version }));
    });
  };

  const uninstallUe4ss = () => {
    setConfirmUe4ss(false);
    void runAction(async () => {
      const report = await modService.uninstallUe4ss(gameRoot);
      if (report.removed_dependent_mods.length > 0) {
        notify.warning(t("mods.toast.ue4ssUninstalledWithDeps", { mods: report.removed_dependent_mods.join(", ") }));
      } else {
        notify.success(t("mods.toast.ue4ssUninstalled"));
      }
    });
  };

  const installNsu = () => {
    if (!gameRoot || !status?.ue4ss_installed) return;
    setProgress({ visible: true, percent: 0, phase: "resolve", mod: "nsu" });
    void runAction(async () => {
      const result = await modService.installNsu(gameRoot);
      setProgress((p) => ({ ...p, visible: false }));
      notify.success(t("mods.toast.nsuInstalled", { version: result.version }));
    });
  };

  const uninstallNsu = () => {
    setConfirmNsu(false);
    void runAction(async () => {
      await modService.uninstallNsu(gameRoot);
      notify.success(t("mods.toast.nsuUninstalled"));
    });
  };

  const toggleNsu = () => {
    if (!status?.nsu_installed) return;
    const next = !status.nsu_enabled;
    void runAction(async () => {
      await modService.setNsuEnabled(gameRoot, next);
      notify.success(t(next ? "mods.toast.nsuEnabledOn" : "mods.toast.nsuEnabledOff"));
    });
  };

  const canInstall = Boolean(gameRoot) && pathValid === true && !busy;
  const canInstallNsu = canInstall && Boolean(status?.ue4ss_installed);

  const pathErrorText =
    PATH_ERROR_KEYS[pathReason] && te(PATH_ERROR_KEYS[pathReason]) ? t(PATH_ERROR_KEYS[pathReason]) : pathReason;

  const ue4ssStatus = !status?.ue4ss_installed
    ? { text: t("mods.status.notInstalled"), cls: "bg-surface-2 text-fg-tertiary" }
    : status.ue4ss_managed
      ? {
          text: `${t("mods.status.installed")}${status.ue4ss_version ? ` · ${status.ue4ss_version}` : ""}`,
          cls: "bg-ok-soft text-ok",
        }
      : { text: t("mods.status.detectedUnmanaged"), cls: "bg-warn-soft text-warn" };

  const nsuStatus = !status?.nsu_installed
    ? { text: t("mods.status.notInstalled"), cls: "bg-surface-2 text-fg-tertiary" }
    : status.nsu_enabled
      ? {
          text: `${t("mods.status.installed")}${status.nsu_version ? ` · ${status.nsu_version}` : ""}`,
          cls: "bg-ok-soft text-ok",
        }
      : { text: t("mods.status.installedDisabled"), cls: "bg-warn-soft text-warn" };

  const modCard = "rounded-surface border border-line bg-surface p-5 shadow-card";

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-6 py-7">
      <header className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-group bg-surface-2 text-fg-secondary">
          <Icon icon={Puzzle} />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-fg">{t("sidebar.mods")}</h1>
          <p className="text-sm text-fg-secondary">{t("mods.description")}</p>
        </div>
      </header>

      <section className={modCard}>
        <h3 className="mb-3 text-sm font-semibold text-fg">{t("mods.gamePath.title")}</h3>
        <div className="flex flex-wrap items-center gap-2 rounded-group bg-surface-2/70 px-4 py-3">
          <span
            className={cn(
              "min-w-0 flex-1 truncate font-mono text-xs",
              gameRoot && pathValid ? "text-fg" : "text-fg-tertiary",
            )}
          >
            {gameRoot || t("mods.gamePath.notSet")}
          </span>
          {pathValid === true && (
            <span className="rounded-pill bg-ok-soft px-2.5 py-0.5 text-[11px] font-semibold text-ok">
              {t("mods.gamePath.validShort")}
            </span>
          )}
          {gameRoot && pathValid === false && (
            <span className="rounded-pill bg-warn-soft px-2.5 py-0.5 text-[11px] font-semibold text-warn">
              {t("mods.gamePath.invalidShort")}
            </span>
          )}
        </div>
        {gameRoot && pathValid === false && pathErrorText && (
          <p className="mt-2 px-1 text-xs text-danger">{pathErrorText}</p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void pickGameFolder()}
            className="rounded-pill bg-primary px-4 py-2 text-xs font-medium text-white transition hover:bg-primary-hover disabled:opacity-50"
          >
            {t("mods.gamePath.choose")}
          </button>
          {gameRoot && pathValid && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void openWin64Folder()}
              className="rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg transition hover:bg-surface-hover disabled:opacity-50"
            >
              {t("mods.gamePath.openFolder")}
            </button>
          )}
        </div>
      </section>

      {progress.visible && (
        <section className={modCard}>
          <div className="mb-2 flex items-center justify-between text-xs text-fg-secondary">
            <span>
              {t("mods.progress.installing")} {progress.mod === "ue4ss" ? "UE4SS" : t("mods.nsu.name")} ·{" "}
              {t(`mods.progress.${progress.phase || "download"}`)}
            </span>
            <span>{Math.round(progress.percent)}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-pill bg-surface-2">
            <div className="h-full rounded-pill bg-primary transition-all" style={{ width: `${progress.percent}%` }} />
          </div>
        </section>
      )}

      <section className={modCard}>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-base font-semibold text-fg">UE4SS</h3>
          <a
            href="https://github.com/EscapeTheBackroomsCommunity/UE4SS/releases"
            target="_blank"
            rel="noreferrer"
            className="text-xs text-primary hover:underline"
          >
            GitHub
          </a>
        </div>
        <p className="text-sm leading-6 text-fg-secondary">{t("mods.ue4ss.desc")}</p>
        <div className="mt-4 flex items-center justify-between gap-3 rounded-group bg-surface-2/60 px-4 py-3">
          <span className="text-xs text-fg-tertiary">{t("mods.status.label")}</span>
          <span className="flex min-w-0 items-center gap-2">
            {status?.ue4ss_installed && status.win64_dir && (
              <span className="max-w-[220px] truncate font-mono text-[10px] text-fg-tertiary" title={status.win64_dir}>
                {status.win64_dir}
              </span>
            )}
            <span className={cn("shrink-0 rounded-pill px-2.5 py-0.5 text-[11px] font-semibold", ue4ssStatus.cls)}>
              {ue4ssStatus.text}
            </span>
          </span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {!status?.ue4ss_installed ? (
            <>
              <button
                type="button"
                disabled={!canInstall}
                onClick={() => installUe4ss("recommended")}
                className="rounded-pill bg-primary px-4 py-2 text-xs font-medium text-white transition hover:bg-primary-hover disabled:opacity-40"
              >
                {t("mods.ue4ss.installRecommended")}
              </button>
              <button
                type="button"
                disabled={!canInstall}
                onClick={() => installUe4ss("latest")}
                className="rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg transition hover:bg-surface-hover disabled:opacity-40"
              >
                {t("mods.ue4ss.installLatest")}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmUe4ss(true)}
              className="rounded-pill bg-danger px-4 py-2 text-xs font-medium text-white transition hover:brightness-95 disabled:opacity-40"
            >
              {t("mods.common.uninstall")}
            </button>
          )}
        </div>
      </section>

      <section className={modCard}>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-base font-semibold text-fg">{t("mods.nsu.name")}</h3>
          <a
            href="https://github.com/Eververdants/NightmareSaveUnlocker/releases"
            target="_blank"
            rel="noreferrer"
            className="text-xs text-primary hover:underline"
          >
            GitHub
          </a>
        </div>
        <p className="text-sm leading-6 text-fg-secondary">{t("mods.nsu.desc")}</p>
        <div className="mt-4 flex items-center justify-between gap-3 rounded-group bg-surface-2/60 px-4 py-3">
          <span className="text-xs text-fg-tertiary">{t("mods.status.label")}</span>
          <span className={cn("rounded-pill px-2.5 py-0.5 text-[11px] font-semibold", nsuStatus.cls)}>
            {nsuStatus.text}
          </span>
        </div>
        {status?.nsu_installed && (
          <div className="mt-3 flex items-center justify-between px-1">
            <span className="text-xs text-fg-secondary" title={t("mods.nsu.enableDesc")}>
              {t("mods.nsu.enabled")}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(status.nsu_enabled)}
              disabled={busy}
              onClick={() => void toggleNsu()}
              className={cn(
                "relative h-6 w-11 rounded-pill transition-colors duration-200 disabled:opacity-50",
                status.nsu_enabled ? "bg-primary" : "bg-surface-2 border border-line",
              )}
            >
              <span
                className={cn(
                  "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200",
                  status.nsu_enabled ? "left-[22px]" : "left-0.5",
                )}
              />
            </button>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!status?.nsu_installed ? (
            <button
              type="button"
              disabled={!canInstallNsu}
              onClick={() => void installNsu()}
              className="rounded-pill bg-primary px-4 py-2 text-xs font-medium text-white transition hover:bg-primary-hover disabled:opacity-40"
            >
              {t("mods.nsu.install")}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmNsu(true)}
              className="rounded-pill bg-danger px-4 py-2 text-xs font-medium text-white transition hover:brightness-95 disabled:opacity-40"
            >
              {t("mods.common.uninstall")}
            </button>
          )}
          {!status?.ue4ss_installed && (
            <span className="text-[11px] text-fg-tertiary">{t("mods.nsu.requiresUe4ss")}</span>
          )}
        </div>
      </section>

      <ConfirmModal
        show={confirmUe4ss}
        type="danger"
        title={t("mods.ue4ss.uninstallTitle")}
        message={t("mods.ue4ss.uninstallMessage")}
        description={
          status && status.dependent_mods.length > 0
            ? `${t("mods.ue4ss.uninstallDependentsPrefix")} ${status.dependent_mods.join(", ")}`
            : t("mods.ue4ss.uninstallNoDependents")
        }
        confirmText={t("mods.common.uninstall")}
        cancelText={t("common.cancel")}
        loading={busy}
        onConfirm={uninstallUe4ss}
        onCancel={() => setConfirmUe4ss(false)}
      />
      <ConfirmModal
        show={confirmNsu}
        type="danger"
        title={t("mods.nsu.uninstallTitle")}
        message={t("mods.nsu.uninstallMessage")}
        confirmText={t("mods.common.uninstall")}
        cancelText={t("common.cancel")}
        loading={busy}
        onConfirm={uninstallNsu}
        onCancel={() => setConfirmNsu(false)}
      />
    </div>
  );
}
