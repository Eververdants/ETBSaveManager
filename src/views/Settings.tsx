import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { writeTextFile, readTextFile } from "@tauri-apps/plugin-fs";
import {
  Code,
  Cpu,
  Download,
  FileCode,
  FileInput,
  FileOutput,
  Gauge,
  Globe,
  GraduationCap,
  LoaderCircle,
  Palette,
  Redo2,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useAppStore } from "@/stores/appStore";
import notify from "@/services/notificationService";
import storage from "@/services/storageService";
import { updateService } from "@/services/updateService";
import { APP_VERSION } from "@/config/version";
import ThemeSelector from "@/components/theme/ThemeSelector";
import Icon from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

function SettingGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-surface border border-line bg-surface/70 p-5 shadow-card">
      <h2 className="mb-4 text-sm font-semibold tracking-wide text-fg">{title}</h2>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

function SettingRow({
  icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-group bg-surface-2 text-fg-secondary">
        <Icon icon={icon} />
      </span>
      <div className="min-w-[180px] flex-1">
        <div className="text-sm font-medium text-fg">{title}</div>
        {description && <div className="mt-0.5 text-xs leading-5 text-fg-tertiary">{description}</div>}
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </div>
  );
}

function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 rounded-pill transition-colors duration-200 disabled:opacity-50",
        checked ? "bg-primary" : "border border-line bg-surface-2",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200",
          checked ? "left-[22px]" : "left-0.5",
        )}
      />
    </button>
  );
}

export default function Settings() {
  const { t } = useI18n();
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const developerModeEnabled = useAppStore((s) => s.developerModeEnabled);
  const setDeveloperMode = useAppStore((s) => s.setDeveloperMode);
  const performanceMonitorEnabled = useAppStore((s) => s.performanceMonitorEnabled);
  const setPerformanceMonitor = useAppStore((s) => s.setPerformanceMonitor);

  const [gpuDisabled, setGpuDisabled] = useState<boolean>(() => {
    const v: unknown = storage.getItem("gpuAccelerationDisabled", false);
    return v === true || v === "true";
  });
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isPacking, setIsPacking] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const backendState = await invoke<boolean>("get_gpu_acceleration_status");
        if (typeof backendState === "boolean") {
          setGpuDisabled(backendState);
          storage.setItem("gpuAccelerationDisabled", backendState);
        }
      } catch {
        /* keep local state */
      }
    })();
  }, []);

  const handleGpuToggle = async (disabled: boolean) => {
    setGpuDisabled(disabled);
    try {
      await invoke("set_gpu_acceleration", { disabled });
      storage.setItem("gpuAccelerationDisabled", disabled);
      notify.info(t(disabled ? "settings.gpuAccelerationDisabled" : "settings.gpuAccelerationEnabled"), {
        duration: 5000,
      });
    } catch (error) {
      setGpuDisabled(!disabled);
      storage.setItem("gpuAccelerationDisabled", !disabled);
      notify.error(`${t("settings.gpuAccelerationChangeFailed")}: ${String(error)}`);
    }
  };

  const handleLanguage = async (lang: string) => {
    try {
      await setLanguage(lang);
      try {
        await invoke("set_window_title", { title: t("app.name") });
      } catch {
        /* ignore title failures */
      }
    } catch {
      notify.error(t("settings.languageSwitchFailed"));
    }
  };

  const checkForUpdates = async (manual: boolean) => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const update = await updateService.checkForUpdates();
      if (update?.shouldUpdate) {
        notify.info(t("settings.newVersionAvailable", { version: update.version }), {
          icon: Download,
          actions: [
            {
              text: t("settings.goToDownload"),
              onClick: () => {
                void updateService.downloadAndInstall().catch(() => notify.error(t("settings.openDownloadPageFailed")));
              },
            },
          ],
        });
      } else if (manual) {
        notify.success(t("settings.latestVersion"));
      }
      return true;
    } catch (error) {
      if (manual) {
        const type = (error as { type?: string })?.type;
        let text = t("settings.updateFailed");
        if (type === "Rate Limit") text = t("settings.rateLimitError");
        else if (type === "Network Connection") text = t("settings.networkError");
        else if (type === "Resource Not Found") text = t("settings.resourceNotFound");
        else if (type === "Access Restricted") text = t("settings.accessDenied");
        notify.error(text, { duration: 8000 });
      }
      return false;
    } finally {
      setCheckingUpdate(false);
    }
  };

  useEffect(() => {
    if (updateService.canCheckUpdate?.()) {
      void checkForUpdates(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parseSav = async () => {
    if (isParsing) return;
    setIsParsing(true);
    try {
      const filePath = await open({ multiple: false, filters: [{ name: "Save Files", extensions: ["sav"] }] });
      if (typeof filePath !== "string") return;
      const result = await invoke<{ success: boolean; json: string }>("convert_sav_to_json", { filePath });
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
      const filePath = await open({ multiple: false, filters: [{ name: "JSON Files", extensions: ["json"] }] });
      if (typeof filePath !== "string") return;
      const content = await readTextFile(filePath);
      const outName = (filePath.split(/[\\/]/).pop() ?? "").replace(/\.json$/i, ".sav");
      const dir = filePath.substring(0, Math.max(filePath.lastIndexOf("\\"), filePath.lastIndexOf("/")));
      await invoke("convert_json_to_sav", { jsonContent: content, outputPath: `${dir}/${outName}` });
      notify.success(t("settings.packSuccess", { filename: outName }));
    } catch (error) {
      notify.error(t("settings.packError", { error: String(error) }));
    } finally {
      setIsPacking(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-6 py-7">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-fg">{t("sidebar.settings")}</h1>
      </header>

      <SettingGroup title={t("settings.appearanceAndLanguage")}>
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-group bg-surface-2 text-fg-secondary">
              <Icon icon={Palette} />
            </span>
            <div>
              <div className="text-sm font-medium text-fg">{t("settings.theme")}</div>
              <div className="mt-0.5 text-xs text-fg-tertiary">{t("settings.themeDescription")}</div>
            </div>
          </div>
          <ThemeSelector />
        </div>
        <SettingRow icon={Globe} title={t("settings.language")} description={t("settings.languageDescription")}>
          <select
            value={language}
            onChange={(e) => void handleLanguage(e.target.value)}
            className="rounded-pill border border-line bg-surface px-4 py-2 text-sm text-fg outline-none"
          >
            <option value="zh-CN">简体中文</option>
            <option value="zh-TW">繁體中文</option>
            <option value="en-US">English</option>
          </select>
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("settings.advancedSettings")}>
        <SettingRow
          icon={Cpu}
          title={t("settings.disableGpuAcceleration")}
          description={t("settings.disableGpuAccelerationDescription")}
        >
          <Switch checked={gpuDisabled} onChange={(v) => void handleGpuToggle(v)} label="GPU acceleration" />
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("settings.systemAndUpdates")}>
        <SettingRow
          icon={Download}
          title={t("settings.checkUpdates")}
          description={t("settings.checkUpdatesDescription")}
        >
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={() => void checkForUpdates(true)}
            className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg transition hover:bg-surface-hover disabled:opacity-50"
          >
            {checkingUpdate && <Icon icon={LoaderCircle} spin />}
            {checkingUpdate ? t("settings.checking") : t("settings.check")}
          </button>
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("settings.developerOptions")}>
        <SettingRow
          icon={Code}
          title={t("settings.developerMode")}
          description={t("settings.developerModeDescription")}
        >
          <Switch checked={developerModeEnabled} onChange={setDeveloperMode} label="Developer mode" />
        </SettingRow>
        {developerModeEnabled && (
          <>
            <SettingRow
              icon={Gauge}
              title={t("settings.performanceMonitor")}
              description={t("settings.performanceMonitorDescription")}
            >
              <Switch
                checked={performanceMonitorEnabled}
                onChange={setPerformanceMonitor}
                label="Performance monitor"
              />
            </SettingRow>
            <SettingRow
              icon={GraduationCap}
              title={t("settings.resetTutorial")}
              description={t("settings.resetTutorialDescription")}
            >
              <button
                type="button"
                onClick={() => {
                  storage.removeItem("quick_create_tutorial_completed");
                  notify.success(t("settings.tutorialReset"));
                }}
                className="inline-flex items-center gap-1.5 rounded-pill bg-warn-soft px-4 py-2 text-xs font-medium text-warn transition hover:brightness-95"
              >
                <Icon icon={Redo2} />
                {t("settings.resetTutorialButton")}
              </button>
            </SettingRow>
            <SettingRow icon={FileCode} title={t("settings.savFileTools")}>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isParsing}
                  onClick={() => void parseSav()}
                  className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg transition hover:bg-surface-hover disabled:opacity-50"
                >
                  <Icon icon={FileInput} />
                  {isParsing ? t("settings.parsing") : t("settings.parseSavFile")}
                </button>
                <button
                  type="button"
                  disabled={isPacking}
                  onClick={() => void packJson()}
                  className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg transition hover:bg-surface-hover disabled:opacity-50"
                >
                  <Icon icon={FileOutput} />
                  {isPacking ? t("settings.packing") : t("settings.packSavFile")}
                </button>
              </div>
            </SettingRow>
          </>
        )}
      </SettingGroup>

      <div className="py-4 text-center text-xs leading-6 text-fg-tertiary">
        <div>{t("settings.versionInfo", { version: APP_VERSION })}</div>
        <div className="opacity-75">{t("settings.developedBy")}</div>
      </div>
    </div>
  );
}
