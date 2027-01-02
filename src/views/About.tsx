import { useEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, Check, Copy, Download, LoaderCircle, Maximize2, MessageSquare } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { releaseNotesData } from "@/i18n";
import { APP_VERSION } from "@/config/version";
import { useAppStore } from "@/stores/appStore";
import notify from "@/services/notificationService";
import BaseModal from "@/components/ui/BaseModal";
import Icon from "@/components/ui/Icon";
import { useAppUpdate } from "@/hooks/useAppUpdate";
import { parseReleaseNotes } from "@/i18n/releaseNotes";
import { cn } from "@/utils/ui/format";

function GithubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 .5C5.73.5.5 5.73.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56v-2.17c-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.71.08-.71 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.43-2.69 5.41-5.25 5.69.41.35.78 1.05.78 2.12v3.14c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.73 18.27.5 12 .5Z" />
    </svg>
  );
}

function categoryTone(key: string): string {
  if (key === "newFeatures") return "bg-primary/12 text-primary";
  if (key === "improvements") return "bg-ok-soft text-ok";
  if (key === "bugFixes") return "bg-warn-soft text-warn";
  if (key === "performance") return "bg-danger-soft text-danger";
  return "bg-fg/[0.08] text-fg-secondary";
}

export default function About() {
  const { t, te, locale } = useI18n();
  const developerModeEnabled = useAppStore((s) => s.developerModeEnabled);
  const setDeveloperMode = useAppStore((s) => s.setDeveloperMode);
  const [clicks, setClicks] = useState(0);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [qrOpen, setQrOpen] = useState(false);

  const update = useAppUpdate(false);
  const notes = useMemo(() => parseReleaseNotes(releaseNotesData[locale] ?? releaseNotesData["en-US"]), [locale]);

  useEffect(() => {
    return () => {
      if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const onVersionClick = () => {
    if (developerModeEnabled) return;
    const next = clicks + 1;
    if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
    if (next >= 5) {
      setClicks(0);
      setDeveloperMode(true);
      notify.success(t("about.developerModeActivated"));
      return;
    }
    setClicks(next);
    clickTimerRef.current = setTimeout(() => setClicks(0), 1800);
  };

  const openExternal = async (url: string) => {
    try {
      await openUrl(url);
    } catch {
      notify.error(t("about.openLinkFailed"));
    }
  };

  const copyVersion = async () => {
    try {
      await navigator.clipboard.writeText(APP_VERSION);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable in browser preview */
    }
  };

  const links: Array<{
    label: string;
    url: string;
    icon?: LucideIcon;
    customIcon?: React.ReactNode;
  }> = [
    {
      label: t("about.sourceCode"),
      url: "https://github.com/Eververdants/ETBSaveManager",
      customIcon: <GithubMark className="h-4 w-4" />,
    },
    {
      label: t("about.releasesDownload"),
      url: "https://github.com/Eververdants/ETBSaveManager/releases",
      icon: Download,
    },
    {
      label: t("sidebar.feedback"),
      url: "https://github.com/Eververdants/ETBSaveManager/issues",
      icon: MessageSquare,
    },
  ];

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
          : update.phase === "available"
            ? t("settings.newVersionAvailable", { version: update.availableVersion ?? "" })
            : update.phase === "latest"
              ? t("settings.latestVersion")
              : update.phase === "error"
                ? t("settings.updateFailed")
                : t("settings.checkUpdates");

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-6">
      {/* Identity poster — dark aurora stage with Backrooms yellow glow */}
      <section className="relative overflow-hidden rounded-sheet bg-[#101216] shadow-[0_16px_48px_-16px_rgba(0,0,0,0.45)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(620px circle at 90% -10%, rgba(245,197,24,0.22), transparent 62%), radial-gradient(560px circle at 6% 110%, color-mix(in srgb, var(--primary) 42%, transparent), transparent 64%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage: "radial-gradient(rgba(255,255,255,0.16) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
            maskImage: "linear-gradient(to right, black, transparent 75%)",
            WebkitMaskImage: "linear-gradient(to right, black, transparent 75%)",
          }}
        />
        <div className="relative flex flex-wrap items-center justify-between gap-6 p-6 min-[960px]:p-8">
          <div className="flex min-w-0 items-center gap-6">
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-surface shadow-[0_16px_32px_-8px_rgba(0,0,0,0.6)]">
              <img src="/app-icon.png" alt="" className="h-full w-full object-cover" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-2xl leading-8 font-bold tracking-tight text-white">{t("app.name")}</h1>
              <p className="mt-1 text-xs leading-5 text-white/60">{t("about.tagline")}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onVersionClick}
                  aria-label={`${t("about.version")} ${APP_VERSION}`}
                  className="flex h-7 items-center gap-2 rounded-pill bg-white/10 px-3 text-xs leading-4 font-semibold text-white transition-colors duration-150 hover:bg-white/20"
                >
                  <span className="font-mono tabular-nums">v{APP_VERSION}</span>
                  {clicks > 0 && (
                    <span aria-hidden="true" className="flex items-center gap-1">
                      {[0, 1, 2, 3, 4].map((dot) => (
                        <span
                          key={dot}
                          className={cn(
                            "h-1 w-1 rounded-full transition-colors duration-150",
                            dot < clicks ? "bg-[#f5c518]" : "bg-white/25",
                          )}
                        />
                      ))}
                    </span>
                  )}
                </button>
                {developerModeEnabled && (
                  <span className="flex h-7 items-center rounded-pill bg-[#f5c518]/16 px-2 text-xs leading-4 font-semibold text-[#f5c518]">
                    {t("about.developerBadge")}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-group bg-white/[0.08] p-3">
            <span
              className={cn(
                "h-2 w-2 shrink-0 rounded-full",
                update.phase === "available" || update.phase === "downloading" || update.phase === "installing"
                  ? "bg-[#f5c518]"
                  : update.phase === "latest"
                    ? "bg-[#30d158]"
                    : update.phase === "error"
                      ? "bg-[#ff453a]"
                      : "animate-pulse bg-white/50",
              )}
            />
            <div className="min-w-32 flex-1">
              <p className="truncate text-xs leading-4 font-semibold text-white">{updateTitle}</p>
              <p
                className={cn(
                  "mt-1 truncate text-xs leading-4",
                  update.phase === "error" ? "text-[#ff6b60]" : "text-white/50",
                )}
              >
                {update.phase === "error" && update.errorMessage
                  ? update.errorMessage
                  : t("settings.currentVersionLabel", { version: APP_VERSION })}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={updateBusy}
                onClick={() => void update.check(true)}
                className="inline-flex h-8 items-center justify-center gap-1 rounded-control bg-white/10 px-3 text-xs font-medium text-white transition-colors duration-150 hover:bg-white/20 disabled:opacity-40"
              >
                {update.checking && <Icon icon={LoaderCircle} className="h-4 w-4" spin />}
                {update.phase === "error" ? t("settings.retry") : t("settings.check")}
              </button>
              {showUpdateAction && (
                <button
                  type="button"
                  disabled={updateBusy}
                  onClick={() => void update.download()}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-control bg-[#f5c518] px-3 text-xs font-semibold text-[#17130a] transition-colors duration-150 hover:bg-[#ffd426] disabled:opacity-40"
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
          </div>
        </div>
      </section>

      {/* Release notes spotlight + specs & links */}
      <div className="mt-4 grid grid-cols-1 items-start gap-4 min-[960px]:grid-cols-12">
        <section className="rounded-surface bg-surface p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] min-[960px]:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xs leading-4 font-semibold text-fg-tertiary">{t("about.releaseNotes")}</h2>
            <button
              type="button"
              onClick={() => void openExternal("https://github.com/Eververdants/ETBSaveManager/releases")}
              className="group inline-flex h-8 items-center gap-1 rounded-control px-2 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.05] hover:text-fg"
            >
              {t("about.releasesDownload")}
              <Icon
                icon={ArrowUpRight}
                className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-1"
              />
            </button>
          </div>

          {notes.groups.length === 0 ? (
            <p className="py-12 text-center text-sm text-fg-tertiary">{t("noReleaseNotes")}</p>
          ) : (
            <>
              <div className="mt-3">
                <div className="flex flex-wrap items-center gap-2">
                  {notes.version && (
                    <span className="rounded-control bg-primary/12 px-2 py-1 text-xs leading-4 font-semibold text-primary tabular-nums">
                      v{notes.version}
                    </span>
                  )}
                  {notes.date && <span className="text-xs leading-4 text-fg-tertiary tabular-nums">{notes.date}</span>}
                </div>
                {notes.title && (
                  <h3 className="mt-2 text-xl leading-7 font-bold tracking-tight text-fg">{notes.title}</h3>
                )}
              </div>

              <div className="mt-5 flex flex-col gap-5">
                {notes.groups.map((group) => (
                  <div key={group.key}>
                    <span
                      className={cn(
                        "inline-flex h-6 items-center rounded-pill px-2 text-xs leading-4 font-semibold",
                        categoryTone(group.key),
                      )}
                    >
                      {group.labelKey && te(group.labelKey) ? t(group.labelKey) : group.fallbackLabel}
                    </span>
                    <ul className="mt-2 flex flex-col gap-2">
                      {group.items.map((item, index) => (
                        <li key={index} className="flex items-start gap-3 text-sm leading-6 text-fg-secondary">
                          <span className="w-5 shrink-0 font-mono text-xs leading-6 font-semibold text-primary/70 tabular-nums">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span className="min-w-0 flex-1">{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-4 min-[960px]:col-span-5">
          <section className="rounded-surface bg-surface p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
            <div className="grid grid-cols-2 gap-x-4 gap-y-4">
              <div className="min-w-0">
                <p className="text-xs leading-4 text-fg-tertiary">{t("about.version")}</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="font-mono text-sm leading-5 font-semibold text-fg tabular-nums">{APP_VERSION}</span>
                  <button
                    type="button"
                    onClick={() => void copyVersion()}
                    aria-label={t("about.version")}
                    title={t("about.version")}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-fg-tertiary transition-colors duration-150 hover:bg-fg/[0.08] hover:text-fg"
                  >
                    <Icon icon={copied ? Check : Copy} className={cn("h-3 w-3", copied && "text-primary")} />
                  </button>
                </div>
              </div>
              <div className="min-w-0">
                <p className="text-xs leading-4 text-fg-tertiary">{t("about.platform")}</p>
                <p className="mt-1 text-sm leading-5 font-semibold text-fg">Windows</p>
              </div>
              <div className="min-w-0">
                <p className="text-xs leading-4 text-fg-tertiary">{t("about.author")}</p>
                <p className="mt-1 truncate text-sm leading-5 font-semibold text-fg">{t("about.authorName")}</p>
              </div>
              <div className="min-w-0">
                <p className="text-xs leading-4 text-fg-tertiary">{t("about.license")}</p>
                <p className="mt-1 truncate text-sm leading-5 font-semibold text-fg">{t("about.licenseName")}</p>
              </div>
            </div>
          </section>

          <section className="rounded-surface bg-surface p-2 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
            {links.map((link) => (
              <button
                key={link.url}
                type="button"
                onClick={() => void openExternal(link.url)}
                className="group flex h-12 w-full items-center gap-3 rounded-control px-3 text-left transition-colors duration-150 hover:bg-fg/[0.05]"
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center text-primary">
                  {link.customIcon ?? (link.icon ? <Icon icon={link.icon} className="h-4 w-4" /> : null)}
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px] leading-5 font-medium text-fg">{link.label}</span>
                <Icon
                  icon={ArrowUpRight}
                  className="h-4 w-4 shrink-0 text-fg-tertiary transition-all duration-150 group-hover:translate-x-1 group-hover:text-primary"
                />
              </button>
            ))}
          </section>

          <section className="rounded-surface bg-surface p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
            <h2 className="text-xs leading-4 font-semibold text-fg-tertiary">{t("about.supportTitle")}</h2>
            <p className="mt-2 text-[13px] leading-5 text-fg-secondary">{t("about.supportDescription")}</p>
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              aria-label={t("about.enlargeQr")}
              title={t("about.enlargeQr")}
              className="group mt-4 flex w-full flex-col items-center gap-3"
            >
              <span className="block w-full max-w-56 overflow-hidden rounded-group bg-white shadow-[0_2px_12px_rgba(0,0,0,0.06)] transition-shadow duration-150 group-hover:shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
                <img
                  src="/reward-qr.png"
                  alt={t("about.rewardQrAlt")}
                  className="block aspect-square w-full object-cover"
                  draggable={false}
                />
              </span>
              <span className="flex items-center gap-1.5 text-xs leading-4 text-fg-tertiary transition-colors duration-150 group-hover:text-fg-secondary">
                <Icon icon={Maximize2} className="h-3.5 w-3.5" />
                {t("about.enlargeQr")}
              </span>
            </button>
          </section>
        </div>
      </div>

      <BaseModal visible={qrOpen} onClose={() => setQrOpen(false)} title={t("about.supportTitle")} maxWidth="480px">
        <div className="flex flex-col items-center gap-4 pb-2">
          <div className="w-full overflow-hidden rounded-group bg-white shadow-[0_4px_20px_rgba(0,0,0,0.1)]">
            <img
              src="/reward-qr.png"
              alt={t("about.rewardQrAlt")}
              className="block aspect-square w-full object-cover"
              draggable={false}
            />
          </div>
          <p className="text-center text-xs leading-4 text-fg-tertiary">{t("about.scanQrHint")}</p>
        </div>
      </BaseModal>

      <p className="mt-6 text-center text-xs leading-4 text-fg-tertiary">{t("archive.disclaimer")}</p>
    </div>
  );
}
