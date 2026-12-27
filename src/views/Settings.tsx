import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import {
  ChevronRight,
  Code2,
  Download,
  FileInput,
  FileOutput,
  LoaderCircle,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Wrench,
  type LucideIcon,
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
import { SettingsGroup, SettingsRow, useSettingsSurfaceStyle } from "@/components/settings/SettingsGroup";
import ThemeGallery from "@/components/settings/ThemeGallery";
import { useAppUpdate } from "@/hooks/useAppUpdate";
import { cn } from "@/lib/utils";

type SectionId = "appearance" | "system" | "tools" | "developer";

interface SectionItem {
  id: SectionId;
  label: string;
  icon: LucideIcon;
}

const secondaryButtonClass =
  "inline-flex h-8 items-center justify-center gap-1 rounded-control bg-fg/[0.07] px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.12] disabled:opacity-40";

export default function Settings() {
  const { t, locale } = useI18n();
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
  const [activeSection, setActiveSection] = useState<SectionId>("appearance");

  const update = useAppUpdate(true);
  const surfaceStyle = useSettingsSurfaceStyle();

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

  const sections = useMemo<SectionItem[]>(() => {
    const items: SectionItem[] = [
      { id: "appearance", label: t("settings.navAppearance"), icon: Palette },
      { id: "system", label: t("settings.navSystem"), icon: SlidersHorizontal },
      { id: "tools", label: t("settings.navTools"), icon: Wrench },
    ];
    if (developerModeEnabled) {
      items.push({ id: "developer", label: t("settings.navDeveloper"), icon: Code2 });
    }
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [developerModeEnabled, locale]);

  useEffect(() => {
    if (!developerModeEnabled && activeSection === "developer") {
      setActiveSection("system");
    }
  }, [developerModeEnabled, activeSection]);

  useEffect(() => {
    const main = document.querySelector("main");
    const onScroll = () => {
      if (main && main.scrollTop + main.clientHeight >= main.scrollHeight - 8) {
        setActiveSection(sections[sections.length - 1].id);
        return;
      }
      const threshold = (main?.getBoundingClientRect().top ?? 0) + 64;
      let current: SectionId = sections[0].id;
      for (const item of sections) {
        const element = document.getElementById(item.id);
        if (element && element.getBoundingClientRect().top <= threshold) current = item.id;
      }
      setActiveSection(current);
    };
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  }, [sections]);

  const activeIndex = Math.max(
    0,
    sections.findIndex((item) => item.id === activeSection),
  );

  const jumpTo = (id: SectionId) => {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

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

  const updateDescription =
    update.phase === "checking"
      ? t("settings.checking")
      : update.phase === "error"
        ? (update.errorMessage ?? t("settings.updateFailed"))
        : update.phase === "available"
          ? t("settings.newVersionAvailable", { version: update.availableVersion ?? "" })
          : update.phase === "latest"
            ? t("settings.latestVersion")
            : t("settings.currentVersionLabel", { version: APP_VERSION });

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-[144px_minmax(0,1fr)] items-start gap-4 px-4 py-6 min-[1120px]:grid-cols-[168px_minmax(0,1fr)] min-[1120px]:gap-6 min-[1120px]:px-6">
      <aside className="sticky top-6 flex flex-col gap-4">
        <div>
          <h1 className="mb-2 h-5 px-1 text-xs leading-5 font-semibold text-fg-secondary">{t("sidebar.settings")}</h1>
          <nav
            aria-label={t("sidebar.settings")}
            style={surfaceStyle}
            className="relative flex flex-col gap-1 rounded-surface p-2 shadow-[0_2px_16px_rgba(0,0,0,0.04)]"
          >
            <span
              aria-hidden="true"
              style={{ transform: `translateY(${activeIndex * 36}px)` }}
              className="pointer-events-none absolute top-2 right-2 left-2 h-8 rounded-control bg-primary/12 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]"
            />
            {sections.map((item) => {
              const active = item.id === activeSection;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => jumpTo(item.id)}
                  className={cn(
                    "relative z-10 flex h-8 w-full items-center gap-2 rounded-control px-2 text-[13px] whitespace-nowrap transition-colors duration-150",
                    active ? "font-semibold text-fg" : "font-medium text-fg-secondary hover:text-fg",
                  )}
                >
                  <Icon icon={item.icon} className={cn("h-4 w-4", active ? "text-primary" : "text-fg-tertiary")} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <Link
          to="/about"
          style={surfaceStyle}
          className="flex items-center gap-3 rounded-surface p-2 shadow-[0_2px_16px_rgba(0,0,0,0.04)] transition-shadow duration-150 hover:shadow-[0_4px_20px_rgba(0,0,0,0.08)]"
        >
          <img src="/app-icon.png" alt="" className="h-8 w-8 shrink-0 rounded-control" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-xs leading-4 font-semibold text-fg">{t("sidebar.about")}</span>
            <span className="text-xs leading-4 text-fg-tertiary">v{APP_VERSION}</span>
          </span>
          <Icon icon={ChevronRight} className="h-4 w-4 text-fg-tertiary" />
        </Link>
      </aside>

      <div className="flex min-w-0 flex-col gap-6">
        <SettingsGroup id="appearance" title={t("settings.theme")}>
          <div className="p-4">
            <ThemeGallery />
          </div>
        </SettingsGroup>

        <SettingsGroup id="system" title={t("settings.navSystem")}>
          <SettingsRow label={t("settings.language")}>
            <SegmentedControl
              label={t("settings.language")}
              value={language}
              onChange={(next) => void handleLanguage(next)}
              options={[
                { value: "zh-CN", label: "简体中文" },
                { value: "zh-TW", label: "繁體中文" },
                { value: "en-US", label: "English" },
              ]}
              className="w-72 max-w-full"
            />
          </SettingsRow>

          <SettingsRow label={t("settings.sidebarPinned")}>
            <Switch checked={sidebarPinned} onChange={setSidebarPinned} label={t("settings.sidebarPinned")} />
          </SettingsRow>

          <SettingsRow label={t("settings.gpuAcceleration")} description={t("settings.gpuRestartDescription")}>
            <Switch
              checked={!gpuDisabled}
              onChange={(enabled) => void handleGpuToggle(enabled)}
              disabled={gpuChanging}
              label={t("settings.gpuAcceleration")}
            />
          </SettingsRow>

          <SettingsRow
            label={t("settings.checkUpdates")}
            description={updateDescription}
            descriptionClassName={update.phase === "error" ? "text-danger" : undefined}
          >
            {update.phase === "available" && (
              <button
                type="button"
                disabled={update.downloading}
                onClick={() => void update.download()}
                className="inline-flex h-8 items-center justify-center gap-1 rounded-control bg-primary px-3 text-xs font-semibold text-white transition-colors duration-150 hover:bg-primary-hover disabled:opacity-40"
              >
                <Icon
                  icon={update.downloading ? LoaderCircle : Download}
                  className="h-4 w-4"
                  spin={update.downloading}
                />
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
          </SettingsRow>
        </SettingsGroup>

        <SettingsGroup id="tools" title={t("settings.navTools")}>
          <SettingsRow label={t("settings.parseSav")} description="SAV → JSON">
            <button type="button" disabled={isParsing} onClick={() => void parseSav()} className={secondaryButtonClass}>
              <Icon icon={isParsing ? LoaderCircle : FileInput} className="h-4 w-4" spin={isParsing} />
              {isParsing ? t("settings.parsing") : t("settings.chooseFile")}
            </button>
          </SettingsRow>
          <SettingsRow label={t("settings.packSav")} description="JSON → SAV">
            <button type="button" disabled={isPacking} onClick={() => void packJson()} className={secondaryButtonClass}>
              <Icon icon={isPacking ? LoaderCircle : FileOutput} className="h-4 w-4" spin={isPacking} />
              {isPacking ? t("settings.packing") : t("settings.chooseFile")}
            </button>
          </SettingsRow>
        </SettingsGroup>

        {developerModeEnabled && (
          <SettingsGroup id="developer" title={t("settings.navDeveloper")}>
            <SettingsRow label={t("settings.developerMode")}>
              <Switch checked={developerModeEnabled} onChange={setDeveloperMode} label={t("settings.developerMode")} />
            </SettingsRow>
            <SettingsRow label={t("settings.performanceMonitor")}>
              <Switch
                checked={performanceMonitorEnabled}
                onChange={setPerformanceMonitor}
                label={t("settings.performanceMonitor")}
              />
            </SettingsRow>
            <SettingsRow label={t("settings.resetTutorial")}>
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
            </SettingsRow>
          </SettingsGroup>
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
