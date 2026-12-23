import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useLocation, useNavigate } from "react-router-dom";
import { useI18n } from "@/i18n/loader";
import { useAppStore } from "@/stores/appStore";
import { useArchiveStore } from "@/stores/archiveStore";
import { cn } from "@/lib/utils";
import SidebarGlyph from "./SidebarGlyph";
import { CHROME_MATERIAL, CHROME_TRANSITION, SIDEBAR_LAYOUT, TITLEBAR_HEIGHT } from "./chromeLayout";

type AppWindow = ReturnType<typeof getCurrentWindow>;

interface RouteChromeInfo {
  titleKey: string;
  subtitleKey?: string;
}

interface NavigationTrail {
  keys: string[];
  index: number;
}

function resolveRouteInfo(pathname: string): RouteChromeInfo {
  if (pathname.startsWith("/edit-archive")) {
    return { titleKey: "editArchive.title", subtitleKey: "sidebar.archiveList" };
  }
  if (pathname.startsWith("/quick-create-archive")) {
    return { titleKey: "quickCreate.title" };
  }
  if (pathname.startsWith("/create-archive")) {
    return { titleKey: "createArchive.title" };
  }
  if (pathname.startsWith("/select-create-mode")) {
    return { titleKey: "createMode.title" };
  }
  if (pathname.startsWith("/settings")) return { titleKey: "sidebar.settings" };
  if (pathname.startsWith("/mods")) return { titleKey: "sidebar.mods" };
  if (pathname.startsWith("/trash")) return { titleKey: "sidebar.trash" };
  if (pathname.startsWith("/about")) return { titleKey: "sidebar.about" };
  return { titleKey: "sidebar.archiveList" };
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
  const archiveCount = useArchiveStore((s) => s.archives.length);

  const [appWindow, setAppWindow] = useState<AppWindow | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [trail, setTrail] = useState<NavigationTrail>(() => ({ keys: [location.key], index: 0 }));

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

  // Track in-session navigation so the toolbar back/forward buttons follow both
  // toolbar clicks and sidebar navigation without external browser history.
  useEffect(() => {
    setTrail((prev) => {
      if (prev.keys[prev.index] === location.key) return prev;
      if (prev.index > 0 && prev.keys[prev.index - 1] === location.key) {
        return { ...prev, index: prev.index - 1 };
      }
      if (prev.index < prev.keys.length - 1 && prev.keys[prev.index + 1] === location.key) {
        return { ...prev, index: prev.index + 1 };
      }
      const keys = [...prev.keys.slice(0, prev.index + 1), location.key];
      return { keys, index: keys.length - 1 };
    });
  }, [location.key]);

  const routeInfo = resolveRouteInfo(location.pathname);
  const isHome = location.pathname === "/";
  const isCreateFlow =
    location.pathname.startsWith("/select-create-mode") ||
    location.pathname.startsWith("/create-archive") ||
    location.pathname.startsWith("/quick-create-archive");

  const title = t(routeInfo.titleKey);
  const subtitle = isHome
    ? t("titlebar.archiveCount", { count: archiveCount })
    : routeInfo.subtitleKey
      ? t(routeInfo.subtitleKey)
      : null;

  const browserHistoryIndex = Number(window.history.state?.idx ?? 0);
  const hasHistoryEntry = trail.index > 0 || browserHistoryIndex > 0;
  const canGoBack = hasHistoryEntry || !isHome;
  const canGoForward = trail.index < trail.keys.length - 1;

  const handleGoBack = () => {
    if (!canGoBack) return;
    if (hasHistoryEntry) navigate(-1);
    else navigate("/");
  };

  const sidebarToggleLabel = !sidebarVisible
    ? t("titlebar.showSidebar")
    : sidebarPinned
      ? t("titlebar.collapseSidebar")
      : t("titlebar.expandSidebar");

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
      {/* Leading toolbar controls */}
      <div data-tauri-drag-region="false" className="flex h-full shrink-0 items-center gap-1.5 pl-2.5">
        <button
          type="button"
          onClick={handleToggleSidebar}
          aria-label={sidebarToggleLabel}
          aria-pressed={sidebarVisible && sidebarPinned}
          title={sidebarToggleLabel}
          className="flex h-8 w-8 items-center justify-center rounded-[7px] text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
        >
          <SidebarGlyph name="sidebar" strokeWidth={1.7} className="h-[17px] w-[17px]" />
        </button>

        <span aria-hidden className="mx-0.5 h-4 w-px bg-line" />

        <div
          className="hidden h-7 items-center rounded-[7px] bg-fg/[0.04] p-0.5 sm:flex"
          role="group"
          aria-label={t("common.back")}
        >
          <button
            type="button"
            disabled={!canGoBack}
            onClick={handleGoBack}
            aria-label={t("common.back")}
            title={t("common.back")}
            className="flex h-6 w-7 items-center justify-center rounded-[5px] text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.08] hover:text-fg disabled:pointer-events-none disabled:opacity-35"
          >
            <SidebarGlyph name="back" strokeWidth={2} className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canGoForward}
            onClick={() => canGoForward && navigate(1)}
            aria-label={t("titlebar.forward")}
            title={t("titlebar.forward")}
            className="flex h-6 w-7 items-center justify-center rounded-[5px] text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.08] hover:text-fg disabled:pointer-events-none disabled:opacity-35"
          >
            <SidebarGlyph name="forward" strokeWidth={2} className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Contextual document / section title */}
      <div
        className="min-w-0 max-w-[320px] shrink py-1 pr-3 pl-2.5"
        title={subtitle ? `${title} — ${subtitle}` : title}
      >
        <div className="truncate text-[13px] leading-4 font-semibold tracking-[-0.01em] text-fg">{title}</div>
        {subtitle && <div className="mt-0.5 truncate text-[10.5px] leading-3.5 text-fg-tertiary">{subtitle}</div>}
      </div>

      {/* Flexible window-drag area */}
      <div className="h-full min-w-[12px] flex-1" />

      {/* Contextual actions */}
      <div data-tauri-drag-region="false" className="flex shrink-0 items-center gap-2 pr-2">
        <button
          type="button"
          onClick={openSearch}
          title={t("titlebar.searchHint")}
          aria-label={t("titlebar.searchHint")}
          className="flex h-8 w-8 items-center justify-center rounded-[7px] text-fg-secondary transition-colors hover:bg-fg/[0.06] hover:text-fg min-[1120px]:hidden"
        >
          <SidebarGlyph name="search" strokeWidth={1.9} className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={openSearch}
          title={t("titlebar.searchHint")}
          className="hidden h-[30px] w-[228px] items-center gap-2 rounded-[7px] border border-fg/[0.08] bg-fg/[0.045] px-2.5 text-left text-[12px] text-fg-tertiary shadow-[0_1px_1px_rgba(0,0,0,0.02)] transition-colors duration-150 hover:bg-fg/[0.075] hover:text-fg-secondary min-[1120px]:flex"
        >
          <SidebarGlyph name="search" strokeWidth={1.9} className="h-[13px] w-[13px] shrink-0" />
          <span className="truncate font-medium">{t("titlebar.searchPlaceholder")}</span>
          <kbd className="ml-auto shrink-0 rounded-[4px] bg-fg/[0.065] px-1.5 py-px font-sans text-[10px] font-medium text-fg-tertiary">
            Ctrl F
          </kbd>
        </button>

        {!isCreateFlow && (
          <button
            type="button"
            onClick={() => navigate("/select-create-mode")}
            title={t("sidebar.createArchive")}
            className="flex h-[30px] items-center gap-1.5 rounded-[7px] bg-primary px-3 text-[12px] font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.14)] transition-colors duration-150 hover:bg-primary-hover"
          >
            <SidebarGlyph name="create" strokeWidth={2.3} className="h-3 w-3" />
            <span className="hidden md:inline">{t("sidebar.createArchive")}</span>
          </button>
        )}
      </div>

      {/* Window controls keep native Windows placement and muscle memory. */}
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
