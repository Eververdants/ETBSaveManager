import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useLocation, useNavigate } from "react-router-dom";
import { useI18n } from "@/i18n/loader";
import { useAppStore } from "@/stores/appStore";
import { cn } from "@/lib/utils";
import SidebarGlyph from "./SidebarGlyph";
import { CHROME_MATERIAL, CHROME_TRANSITION, SIDEBAR_LAYOUT, TITLEBAR_HEIGHT } from "./chromeLayout";

type AppWindow = ReturnType<typeof getCurrentWindow>;

function resolveTitle(pathname: string): string {
  if (pathname.startsWith("/edit-archive")) return "editArchive.title";
  if (pathname.startsWith("/quick-create-archive")) return "quickCreate.title";
  if (pathname.startsWith("/create-archive")) return "createArchive.title";
  if (pathname.startsWith("/select-create-mode")) return "createMode.title";
  if (pathname.startsWith("/settings")) return "sidebar.settings";
  if (pathname.startsWith("/mods")) return "sidebar.mods";
  if (pathname.startsWith("/trash")) return "sidebar.trash";
  if (pathname.startsWith("/about")) return "sidebar.about";
  return "sidebar.archiveList";
}

function WindowControlIcon({ kind, maximized }: { kind: "minimize" | "maximize" | "close"; maximized?: boolean }) {
  return (
    <svg
      viewBox="0 0 12 12"
      className="h-[11px] w-[11px]"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.15}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === "minimize" && <path d="M2 6h8" />}
      {kind === "maximize" &&
        (maximized ? (
          <>
            <path d="M3.5 3.5V2h6.5v6.5H8.5" />
            <rect x="2" y="3.5" width="6.5" height="6.5" rx="0.6" />
          </>
        ) : (
          <rect x="2.25" y="2.25" width="7.5" height="7.5" rx="0.7" />
        ))}
      {kind === "close" && <path d="M3 3l6 6M9 3L3 9" />}
    </svg>
  );
}

export default function TitleBar() {
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();

  const sidebarVisible = useAppStore((s) => s.sidebarVisible);
  const sidebarPinned = useAppStore((s) => s.sidebarPinned);
  const toggleSidebarVisible = useAppStore((s) => s.toggleSidebar);
  const setSidebarPinned = useAppStore((s) => s.setSidebarPinned);

  const [appWindow, setAppWindow] = useState<AppWindow | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    let disposed = false;
    let unlistenResize: (() => void) | undefined;

    try {
      const currentWindow = getCurrentWindow();
      setAppWindow(currentWindow);
      void currentWindow
        .isMaximized()
        .then((value) => {
          if (!disposed) setIsMaximized(value);
        })
        .catch(() => {});
      void currentWindow
        .onResized(() => {
          void currentWindow
            .isMaximized()
            .then((value) => {
              if (!disposed) setIsMaximized(value);
            })
            .catch(() => {});
        })
        .then((unlisten) => {
          if (disposed) unlisten();
          else unlistenResize = unlisten;
        })
        .catch(() => {});
    } catch {
      setAppWindow(null);
    }

    return () => {
      disposed = true;
      unlistenResize?.();
    };
  }, []);

  const isHome = location.pathname === "/";
  const isCreateFlow =
    location.pathname.startsWith("/select-create-mode") ||
    location.pathname.startsWith("/create-archive") ||
    location.pathname.startsWith("/quick-create-archive");

  const toggleLabel = sidebarPinned ? t("titlebar.collapseSidebar") : t("titlebar.expandSidebar");

  const handleToggleSidebar = () => {
    if (!sidebarVisible) {
      setSidebarPinned(true);
      toggleSidebarVisible();
    } else {
      setSidebarPinned(!sidebarPinned);
    }
  };

  const openSearch = () => {
    if (isHome) {
      window.dispatchEvent(new CustomEvent("open-archive-search", { detail: { source: "titlebar", mode: "open" } }));
    } else {
      window.dispatchEvent(new CustomEvent("open-global-search"));
    }
  };

  const handleToggleMaximize = () => {
    if (!appWindow) return;
    void appWindow
      .toggleMaximize()
      .then(() => appWindow.isMaximized())
      .then(setIsMaximized)
      .catch(() => {});
  };

  return (
    <header
      id="titlebar"
      data-tauri-drag-region="deep"
      style={{
        left: sidebarVisible ? (sidebarPinned ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed) : 0,
        height: TITLEBAR_HEIGHT,
      }}
      className={cn(
        "fixed top-0 right-0 z-[100] flex items-center border-b border-line text-fg select-none",
        CHROME_MATERIAL,
        "transition-[left]",
        CHROME_TRANSITION,
      )}
    >
      <div data-tauri-drag-region="false" className="flex h-full shrink-0 items-center pl-2.5">
        <button
          type="button"
          onClick={handleToggleSidebar}
          aria-label={toggleLabel}
          aria-pressed={sidebarVisible && sidebarPinned}
          title={toggleLabel}
          className="flex h-8 w-8 items-center justify-center rounded-[7px] text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
        >
          <SidebarGlyph name="sidebar" strokeWidth={1.7} className="h-[17px] w-[17px]" />
        </button>
        <span aria-hidden className="mx-2 h-4 w-px bg-line" />
      </div>

      <div className="min-w-0 shrink truncate text-[13px] font-semibold tracking-[-0.01em] text-fg">
        {t(resolveTitle(location.pathname))}
      </div>

      <div className="h-full min-w-[12px] flex-1" />

      <div data-tauri-drag-region="false" className="flex shrink-0 items-center gap-2 pr-2">
        <button
          type="button"
          onClick={openSearch}
          title={t("titlebar.searchPlaceholder")}
          aria-label={t("titlebar.searchPlaceholder")}
          className="flex h-8 w-8 items-center justify-center rounded-[7px] text-fg-secondary transition-colors hover:bg-fg/[0.06] hover:text-fg min-[1000px]:hidden"
        >
          <SidebarGlyph name="search" strokeWidth={1.9} className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={openSearch}
          title={t("titlebar.searchPlaceholder")}
          className="hidden h-[30px] w-[200px] items-center gap-2 rounded-[7px] border border-fg/[0.08] bg-fg/[0.045] px-2.5 text-left text-[12px] text-fg-tertiary shadow-[0_1px_1px_rgba(0,0,0,0.02)] transition-colors duration-150 hover:bg-fg/[0.075] hover:text-fg-secondary min-[1000px]:flex"
        >
          <SidebarGlyph name="search" strokeWidth={1.9} className="h-[13px] w-[13px] shrink-0" />
          <span className="truncate font-medium">{t("titlebar.searchPlaceholder")}</span>
        </button>

        {!isCreateFlow && (
          <button
            type="button"
            onClick={() => navigate("/select-create-mode")}
            title={t("sidebar.createArchive")}
            className="flex h-[30px] items-center gap-1.5 rounded-[7px] bg-primary px-3 text-[12px] font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.14)] transition-colors duration-150 hover:bg-primary-hover"
          >
            <SidebarGlyph name="create" strokeWidth={2.3} className="h-3 w-3" />
            <span className="hidden sm:inline">{t("sidebar.createArchive")}</span>
          </button>
        )}
      </div>

      <div data-tauri-drag-region="false" className="flex h-full shrink-0 items-stretch">
        <button
          type="button"
          className="titlebar-button flex w-[46px] items-center justify-center rounded-none text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
          onClick={() => void appWindow?.minimize().catch(() => {})}
          aria-label={t("titlebar.minimize")}
          title={t("titlebar.minimize")}
        >
          <WindowControlIcon kind="minimize" />
        </button>
        <button
          type="button"
          className="titlebar-button flex w-[46px] items-center justify-center rounded-none text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
          onClick={handleToggleMaximize}
          aria-label={isMaximized ? t("titlebar.restore") : t("titlebar.maximize")}
          title={isMaximized ? t("titlebar.restore") : t("titlebar.maximize")}
        >
          <WindowControlIcon kind="maximize" maximized={isMaximized} />
        </button>
        <button
          type="button"
          className="titlebar-button flex w-[46px] items-center justify-center rounded-none text-fg-secondary transition-colors duration-150 hover:bg-[#e5484d] hover:text-white"
          onClick={() => void appWindow?.close().catch(() => {})}
          aria-label={t("titlebar.close")}
          title={t("titlebar.close")}
        >
          <WindowControlIcon kind="close" />
        </button>
      </div>
    </header>
  );
}
