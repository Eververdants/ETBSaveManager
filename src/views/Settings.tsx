import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import {
  ArrowRight,
  CircleCheck,
  Cpu,
  Download,
  FileCode,
  FileJson,
  FolderOpen,
  LoaderCircle,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useAppStore } from "@/stores/appStore";
import notify from "@/services/notificationService";
import storage from "@/services/storageService";
import { APP_VERSION } from "@/config/version";
import Icon from "@/components/ui/Icon";
import Switch from "@/components/ui/Switch";
import SegmentedControl from "@/components/ui/SegmentedControl";
import ConfirmModal from "@/components/ui/ConfirmModal";
import ThemeStudio from "@/components/settings/ThemeStudio";
import { useAppUpdate } from "@/hooks/useAppUpdate";
import { cn } from "@/lib/utils";

const secondaryButtonClass =
  "inline-flex h-8 items-center justify-center gap-1 rounded-control bg-fg/[0.07] px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.12] disabled:opacity-40";

export default function Settings() {
  const { t } = useI18n();
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const sidebarPinned = useAppStore((s) => s.sidebarPinned);
  const setSidebarPinned = useAppStore((s) => s.setSidebarPinned);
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
  const [isParsing, setIsParsing] = useState(false);
  const [isPacking, setIsPacking] = useState(false);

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
      notify.error(`${t("settings.gpuAccelerationChangeFailed")}: ${String(error)}`);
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
      await setLanguage(nextLanguage);
      try {
        await invoke("set_window_title", { title: t("app.name") });
      } catch {
        /* browser preview */
      }
    } catch {
      notify.error(t("settings.languageSwitchFailed"));
    }
  };

  const parseSav = async () => {
    if (isParsing) return;
    setIsParsing(true);
    try {
      const filePath = await open({
        multiple: false,
        filters: [{ name: "Save Files", extensions: ["sav"] }],
      });
      if (typeof filePath !== "string") return;
      const result = await invoke<{ success: boolean; json: string }>("convert_sav_to_json", {
        filePath,
      });
      if (!result?.success || !result?.json) throw new Error("invalid result");
      const fileName = filePath.split(/[\\/]/).pop() ?? "";
      const outName = fileName.replace(/\.sav$/i, ".json");
      const dir = filePath.substring(0, Math.max(filePath.lastIndexOf("\\"), filePath.lastIndexOf("/")));
      await writeTextFile(`${dir}/${outName}`, result.json);
      notify.success(t("settings.parseSuccess", { filename: outName }));
    } catch (error) {
      notify.error(t("settings.parseError", { error: String(error) }));
    } finally {
      setIsParsing(false);
    }
  };

  const packJson = async () => {
    if (isPacking) return;
    setIsPacking(true);
    try {
      const filePath = await open({
        multiple: false,
        filters: [{ name: "JSON Files", extensions: ["json"] }],
      });
      if (typeof filePath !== "string") return;
      const content = await readTextFile(filePath);
      const outName = (filePath.split(/[\\/]/).pop() ?? "").replace(/\.json$/i, ".sav");
      const dir = filePath.substring(0, Math.max(filePath.lastIndexOf("\\"), filePath.lastIndexOf("/")));
      await invoke("convert_json_to_sav", {
        jsonContent: content,
        outputPath: `${dir}/${outName}`,
      });
      notify.success(t("settings.packSuccess", { filename: outName }));
    } catch (error) {
      notify.error(t("settings.packError", { error: String(error) }));
    } finally {
      setIsPacking(false);
    }
  };

  const updateTitle =
    update.phase === "checking"
      ? t("settings.checking")
      : update.phase === "error"
        ? (update.errorMessage ?? t("settings.updateFailed"))
        : update.phase === "available"
          ? t("settings.newVersionAvailable", { version: update.availableVersion ?? "" })
          : update.phase === "latest"
            ? t("settings.latestVersion")
            : t("settings.checkUpdates");

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-6 py-6">
      <ThemeStudio sidebarPinned={sidebarPinned} onSidebarPinnedChange={setSidebarPinned} />

      {/* System controls + Save conversion studio */}
      <div className="grid grid-cols-1 items-stretch gap-4 min-[960px]:grid-cols-12">
        <section className="flex flex-col rounded-surface bg-surface p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] min-[960px]:col-span-5">
          <h2 className="mb-2 flex h-6 items-center gap-2 px-1 text-xs leading-4 font-semibold text-fg-secondary">
            <Icon icon={SlidersHorizontal} className="h-4 w-4 text-primary" />
            {t("settings.navSystem")}
          </h2>

          <div className="divide-y divide-fg/[0.06]">
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-3 py-2">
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

            <div className="flex min-h-11 flex-wrap items-center justify-between gap-3 py-2">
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

            <div className="flex min-h-11 flex-wrap items-center justify-between gap-3 py-2">
              <span className="text-[13px] leading-5 font-medium text-fg">{t("settings.developerMode")}</span>
              <Switch checked={developerModeEnabled} onChange={setDeveloperMode} label={t("settings.developerMode")} />
            </div>
          </div>
        </section>

        <section className="flex flex-col rounded-surface bg-surface p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] min-[960px]:col-span-7">
          <h2 className="mb-3 flex h-6 items-center justify-between gap-3 px-1 text-xs leading-4 font-semibold text-fg-secondary">
            <span>{t("settings.navTools")}</span>
            <span className="font-mono text-xs font-normal text-fg-tertiary">.sav ⇄ .json</span>
          </h2>

          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={isParsing}
              onClick={() => void parseSav()}
              className="group flex flex-col justify-between rounded-group bg-gradient-to-br from-primary/[0.14] to-primary/[0.03] p-4 text-left transition-[background-color,transform,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-1 hover:shadow-[0_8px_24px_-8px_color-mix(in_srgb,var(--primary)_35%,transparent)] active:translate-y-0 disabled:opacity-50"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-9 items-center gap-1 rounded-control bg-surface px-2 shadow-[0_2px_6px_rgba(0,0,0,0.06)]">
                  <Icon icon={FileCode} className="h-4 w-4 text-fg-secondary" />
                  <span className="font-mono text-xs font-bold text-fg">SAV</span>
                </span>
                <Icon
                  icon={ArrowRight}
                  className="h-4 w-4 shrink-0 text-primary transition-transform duration-200 group-hover:translate-x-1"
                />
                <span className="flex h-9 items-center gap-1 rounded-control bg-primary px-2 text-white shadow-[0_4px_12px_color-mix(in_srgb,var(--primary)_30%,transparent)]">
                  <Icon icon={FileJson} className="h-4 w-4" />
                  <span className="font-mono text-xs font-bold">JSON</span>
                </span>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <span className="text-sm leading-5 font-semibold text-fg">{t("settings.parseSav")}</span>
                <span className="flex items-center gap-1 text-xs leading-4 font-medium text-fg-secondary transition-colors group-hover:text-primary">
                  <Icon icon={isParsing ? LoaderCircle : FolderOpen} className="h-4 w-4" spin={isParsing} />
                  {isParsing ? t("settings.parsing") : t("settings.chooseFile")}
                </span>
              </div>
            </button>

            <button
              type="button"
              disabled={isPacking}
              onClick={() => void packJson()}
              className="group flex flex-col justify-between rounded-group bg-gradient-to-bl from-primary/[0.14] to-primary/[0.03] p-4 text-left transition-[background-color,transform,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-1 hover:shadow-[0_8px_24px_-8px_color-mix(in_srgb,var(--primary)_35%,transparent)] active:translate-y-0 disabled:opacity-50"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-9 items-center gap-1 rounded-control bg-surface px-2 shadow-[0_2px_6px_rgba(0,0,0,0.06)]">
                  <Icon icon={FileJson} className="h-4 w-4 text-fg-secondary" />
                  <span className="font-mono text-xs font-bold text-fg">JSON</span>
                </span>
                <Icon
                  icon={ArrowRight}
                  className="h-4 w-4 shrink-0 text-primary transition-transform duration-200 group-hover:translate-x-1"
                />
                <span className="flex h-9 items-center gap-1 rounded-control bg-primary px-2 text-white shadow-[0_4px_12px_color-mix(in_srgb,var(--primary)_30%,transparent)]">
                  <Icon icon={FileCode} className="h-4 w-4" />
                  <span className="font-mono text-xs font-bold">SAV</span>
                </span>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <span className="text-sm leading-5 font-semibold text-fg">{t("settings.packSav")}</span>
                <span className="flex items-center gap-1 text-xs leading-4 font-medium text-fg-secondary transition-colors group-hover:text-primary">
                  <Icon icon={isPacking ? LoaderCircle : FolderOpen} className="h-4 w-4" spin={isPacking} />
                  {isPacking ? t("settings.packing") : t("settings.chooseFile")}
                </span>
              </div>
            </button>
          </div>
        </section>
      </div>

      {/* Update banner + developer strip */}
      <div className={cn("grid grid-cols-1 items-stretch gap-4", developerModeEnabled && "min-[960px]:grid-cols-12")}>
        <section
          className={cn(
            "flex flex-wrap items-center justify-between gap-4 rounded-surface px-4 py-3 shadow-[0_2px_12px_rgba(0,0,0,0.04)]",
            update.phase === "available" ? "bg-gradient-to-r from-primary/[0.12] via-surface to-surface" : "bg-surface",
            developerModeEnabled && "min-[960px]:col-span-7",
          )}
        >
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-200",
                update.phase === "available"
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
                  update.phase === "checking"
                    ? LoaderCircle
                    : update.phase === "available"
                      ? Download
                      : update.phase === "latest"
                        ? CircleCheck
                        : Cpu
                }
                className="h-4 w-4"
                spin={update.phase === "checking"}
              />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm leading-5 font-semibold text-fg">{updateTitle}</h2>
              <p
                className={cn("mt-1 text-xs leading-4", update.phase === "error" ? "text-danger" : "text-fg-tertiary")}
              >
                {update.phase === "error"
                  ? update.errorMessage
                  : t("settings.currentVersionLabel", { version: APP_VERSION })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {update.phase === "available" && (
              <button
                type="button"
                disabled={update.downloading}
                onClick={() => void update.download()}
                className="inline-flex h-8 items-center justify-center gap-1 rounded-control bg-primary px-4 text-xs font-semibold text-white shadow-[0_2px_8px_color-mix(in_srgb,var(--primary)_25%,transparent)] transition-colors duration-150 hover:bg-primary-hover disabled:opacity-40"
              >
                {update.downloading && <Icon icon={LoaderCircle} className="h-4 w-4" spin />}
                {t("settings.download")}
              </button>
            )}
            <button
              type="button"
              disabled={update.checking}
              onClick={() => void update.check(true)}
              className={secondaryButtonClass}
            >
              {update.checking && <Icon icon={LoaderCircle} className="h-4 w-4" spin />}
              {update.checking
                ? t("settings.checking")
                : update.phase === "error"
                  ? t("settings.retry")
                  : t("settings.check")}
            </button>
          </div>
        </section>

        {developerModeEnabled && (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-surface bg-surface p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] min-[960px]:col-span-5">
            <div className="flex items-center gap-3">
              <span className="text-[13px] leading-5 font-medium text-fg">{t("settings.performanceMonitor")}</span>
              <Switch
                checked={performanceMonitorEnabled}
                onChange={setPerformanceMonitor}
                label={t("settings.performanceMonitor")}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs leading-4 text-fg-secondary">{t("settings.resetTutorial")}</span>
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
            </div>
          </section>
        )}
      </div>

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
