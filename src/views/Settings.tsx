import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CircleCheck, Cpu, Download, LoaderCircle, RotateCcw, SlidersHorizontal, Wrench, X } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useAppStore } from "@/stores/appStore";
import notify from "@/services/notificationService";
import storage from "@/services/storageService";
import { APP_VERSION } from "@/config/version";
import { normalizeInvokeError } from "@/adapters/tauri/archiveAdapter";
import Icon from "@/components/ui/Icon";
import Switch from "@/components/ui/Switch";
import SegmentedControl from "@/components/ui/SegmentedControl";
import ConfirmModal from "@/components/ui/ConfirmModal";
import ThemeStudio from "@/components/settings/ThemeStudio";
import { useAppUpdate } from "@/hooks/useAppUpdate";
import { cn } from "@/utils/ui/format";

const secondaryButtonClass =
  "inline-flex h-9 items-center justify-center gap-1 rounded-control bg-fg/[0.07] px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.12] disabled:opacity-40";

const cardClass = "rounded-surface bg-surface shadow-[0_2px_12px_rgba(0,0,0,0.04)]";

export default function Settings() {
  const { t } = useI18n();
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const developerModeEnabled = useAppStore((s) => s.developerModeEnabled);
  const setDeveloperMode = useAppStore((s) => s.setDeveloperMode);
  const performanceMonitorEnabled = useAppStore((s) => s.performanceMonitorEnabled);
  const setPerformanceMonitor = useAppStore((s) => s.setPerformanceMonitor);

  const [gpuDisabled, setGpuDisabled] = useState<boolean>(() => {
    const value: unknown = storage.getItem("gpuAccelerationDisabled", false);
    return value === true || value === "true";
  });
  const [gpuChanging, setGpuChanging] = useState(false);
  const [restartConfirm, setRestartConfirm] = useState(false);
  const [restarting, setRestarting] = useState(false);

  const update = useAppUpdate(true);

  useEffect(() => {
    let alive = true;
    void invoke<boolean>("get_gpu_acceleration_status")
      .then((backendState) => {
        if (!alive || typeof backendState !== "boolean") return;
        setGpuDisabled(backendState);
        storage.setItem("gpuAccelerationDisabled", backendState);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const handleGpuToggle = async (enabled: boolean) => {
    if (gpuChanging) return;
    const disabled = !enabled;
    setGpuChanging(true);
    setGpuDisabled(disabled);
    try {
      const needsRestart = await invoke<boolean>("set_gpu_acceleration", { disabled });
      storage.setItem("gpuAccelerationDisabled", disabled);
      if (needsRestart) setRestartConfirm(true);
    } catch (error) {
      setGpuDisabled(!disabled);
      storage.setItem("gpuAccelerationDisabled", !disabled);
      notify.error(`${t("settings.gpuAccelerationChangeFailed")}: ${normalizeInvokeError(error)}`);
    } finally {
      setGpuChanging(false);
    }
  };

  const restartApp = async () => {
    setRestarting(true);
    try {
      await invoke("restart_app");
    } catch {
      setRestarting(false);
      setRestartConfirm(false);
      notify.error(t("settings.restartFailed"));
    }
  };

  const handleLanguage = async (nextLanguage: string) => {
    try {
      const ok = await setLanguage(nextLanguage);
      if (!ok) {
        notify.error(t("settings.languageSwitchFailed"));
        return;
      }
      // Window title is updated by the useI18nStore subscription in main.tsx
      // with the new locale; calling set_window_title here would briefly set
      // the old language's title from this closure.
    } catch {
      notify.error(t("settings.languageSwitchFailed"));
    }
  };

  const updateBusy = update.checking || update.downloading || update.installing;
  const showUpdateAction = update.phase === "available" || update.downloading || update.installing;
  const updateProgressSuffix = update.progress !== null ? ` ${update.progress}%` : "";
  const updateTitle =
    update.phase === "checking"
      ? t("settings.checking")
      : update.phase === "downloading"
        ? `${t("settings.downloadingUpdate")}${updateProgressSuffix}`
        : update.phase === "installing"
          ? t("settings.installingUpdate")
          : update.phase === "error"
            ? (update.errorMessage ?? t("settings.updateFailed"))
            : update.phase === "available"
              ? t("settings.newVersionAvailable", { version: update.availableVersion ?? "" })
              : update.phase === "latest"
                ? t("settings.latestVersion")
                : t("settings.checkUpdates");

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-6 py-6">
      <ThemeStudio />

      <div className="grid grid-cols-1 items-start gap-4 min-[960px]:grid-cols-12">
        <section className={cn(cardClass, "p-4 min-[960px]:col-span-7")}>
          <h2 className="mb-2 flex h-6 items-center gap-2 px-1 text-xs leading-4 font-semibold text-fg-secondary">
            <Icon icon={SlidersHorizontal} className="h-4 w-4 text-primary" />
            {t("settings.navSystem")}
          </h2>

          <div className="divide-y divide-fg/[0.06]">
            <div className="flex min-h-12 flex-wrap items-center justify-between gap-3 py-2">
              <span className="text-[13px] leading-5 font-medium text-fg">{t("settings.language")}</span>
              <SegmentedControl
                label={t("settings.language")}
                value={language}
                onChange={(next) => void handleLanguage(next)}
                options={[
                  { value: "zh-CN", label: "简体中文" },
                  { value: "zh-TW", label: "繁體中文" },
                  { value: "en-US", label: "English" },
                ]}
                className="w-56 max-w-full"
              />
            </div>

            <div className="flex min-h-12 flex-wrap items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <div className="text-[13px] leading-5 font-medium text-fg">{t("settings.gpuAcceleration")}</div>
                <div className="text-xs leading-4 text-fg-tertiary">{t("settings.gpuRestartDescription")}</div>
              </div>
              <Switch
                checked={!gpuDisabled}
                onChange={(enabled) => void handleGpuToggle(enabled)}
                disabled={gpuChanging}
                label={t("settings.gpuAcceleration")}
              />
            </div>
          </div>
        </section>

        <div className="flex flex-col gap-4 min-[960px]:col-span-5">
          <section
            className={cn(
              cardClass,
              "flex flex-col justify-between gap-3 p-4",
              showUpdateAction && "bg-gradient-to-br from-primary/[0.12] via-surface to-surface",
            )}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-200",
                  showUpdateAction
                    ? "bg-primary text-white"
                    : update.phase === "latest"
                      ? "bg-ok-soft text-ok"
                      : update.phase === "error"
                        ? "bg-danger-soft text-danger"
                        : "bg-fg/[0.06] text-fg-secondary",
                )}
              >
                <Icon
                  icon={
                    update.phase === "checking" || update.downloading || update.installing
                      ? LoaderCircle
                      : update.phase === "available"
                        ? Download
                        : update.phase === "latest"
                          ? CircleCheck
                          : Cpu
                  }
                  className="h-4 w-4"
                  spin={update.phase === "checking" || update.downloading || update.installing}
                />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm leading-5 font-semibold text-fg">{updateTitle}</h2>
                <p
                  className={cn(
                    "mt-1 truncate text-xs leading-4",
                    update.phase === "error" ? "text-danger" : "text-fg-tertiary",
                  )}
                >
                  {update.phase === "error"
                    ? update.errorMessage
                    : t("settings.currentVersionLabel", { version: APP_VERSION })}
                </p>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                disabled={updateBusy}
                onClick={() => void update.check(true)}
                className={cn(secondaryButtonClass, showUpdateAction ? "flex-none" : "flex-1")}
              >
                {update.checking && <Icon icon={LoaderCircle} className="h-4 w-4" spin />}
                {update.checking
                  ? t("settings.checking")
                  : update.phase === "error"
                    ? t("settings.retry")
                    : t("settings.check")}
              </button>
              {showUpdateAction && (
                <button
                  type="button"
                  disabled={updateBusy}
                  onClick={() => void update.download()}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-control bg-primary px-4 text-xs font-semibold text-white shadow-[0_2px_8px_color-mix(in_srgb,var(--primary)_25%,transparent)] transition-colors duration-150 hover:bg-primary-hover disabled:opacity-40"
                >
                  {(update.downloading || update.installing) && <Icon icon={LoaderCircle} className="h-4 w-4" spin />}
                  {update.downloading
                    ? `${t("settings.downloading")}${updateProgressSuffix}`
                    : update.installing
                      ? t("settings.installing")
                      : t("settings.downloadAndInstall")}
                </button>
              )}
            </div>
          </section>
        </div>
      </div>

      {developerModeEnabled && (
        <section className={cn(cardClass, "flex flex-wrap items-center justify-between gap-4 px-4 py-3")}>
          <div className="flex h-6 items-center gap-2">
            <Icon icon={Wrench} className="h-4 w-4 text-primary" />
            <h2 className="text-xs leading-4 font-semibold text-fg-secondary">{t("settings.developerOptions")}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-3">
              <span className="text-[13px] leading-5 font-medium text-fg">{t("settings.performanceMonitor")}</span>
              <Switch
                checked={performanceMonitorEnabled}
                onChange={setPerformanceMonitor}
                label={t("settings.performanceMonitor")}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                storage.removeItem("quick_create_tutorial_completed");
                notify.success(t("settings.tutorialReset"));
              }}
              className={secondaryButtonClass}
            >
              <Icon icon={RotateCcw} className="h-4 w-4" />
              {t("settings.resetTutorialButton")}
            </button>

            <button
              type="button"
              onClick={() => setDeveloperMode(false)}
              aria-label={t("settings.exitDeveloperMode")}
              title={t("settings.exitDeveloperMode")}
              className="-mr-1 flex h-6 w-6 items-center justify-center rounded-full text-fg-tertiary transition-colors duration-150 hover:bg-fg/[0.08] hover:text-fg"
            >
              <Icon icon={X} className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      <ConfirmModal
        show={restartConfirm}
        title={t("settings.restartConfirmTitle")}
        message={t("settings.restartPrompt")}
        type="info"
        confirmText={t("settings.restartNow")}
        cancelText={t("settings.restartLater")}
        loading={restarting}
        onConfirm={() => void restartApp()}
        onCancel={() => {
          if (!restarting) setRestartConfirm(false);
        }}
      />
    </div>
  );
}
