import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useLocation } from "react-router-dom";
import { useI18n } from "@/i18n/loader";
import { useAppStore } from "@/stores/appStore";
import { cn } from "@/utils/ui/format";
import SidebarGlyph from "./SidebarGlyph";
import TitleBarSearch from "./TitleBarSearch";
import TrashTitleBarMeta from "@/components/trash/TrashTitleBarMeta";
import { CHROME_MATERIAL, CHROME_TRANSITION, SIDEBAR_LAYOUT, TITLEBAR_HEIGHT } from "./chromeLayout";

type AppWindow = ReturnType<typeof getCurrentWindow>;

function resolveTitle(pathname: string): string {
  if (pathname.startsWith("/edit-archive")) return "editArchive.title";
  if (
    pathname.startsWith("/quick-create-archive") ||
    pathname.startsWith("/create-archive") ||
    pathname.startsWith("/select-create-mode")
  ) {
    return "createMode.title";
  }
  if (pathname.startsWith("/settings")) return "sidebar.settings";
  if (pathname.startsWith("/mods")) return "sidebar.mods";
  if (pathname.startsWith("/trash")) return "sidebar.trash";
  if (pathname.startsWith("/about")) return "sidebar.about";
  return "sidebar.archiveList";
}

/** The titlebar search only makes sense on list pages that own a searchable collection. */
export function isTitleBarSearchRoute(pathname: string): boolean {
  if (pathname === "/" || pathname === "/mods" || pathname === "/trash") return true;
  // Mod detail (`/mods/:modId`) only — the nested download page hosts its own WebView.
  return /^\/mods\/[^/]+\/?$/.test(pathname);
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

  const sidebarWidth = sidebarVisible ? (sidebarPinned ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed) : 0;
  const toggleLabel = sidebarPinned ? t("titlebar.collapseSidebar") : t("titlebar.expandSidebar");

  const handleToggleSidebar = () => {
    if (!sidebarVisible) {
      setSidebarPinned(true);
      toggleSidebarVisible();
    } else {
      setSidebarPinned(!sidebarPinned);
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
    <>
      <header
        id="titlebar"
        data-tauri-drag-region="deep"
        style={{ left: sidebarWidth, height: TITLEBAR_HEIGHT }}
        className={cn(
          "fixed top-0 right-0 z-[100] flex items-center text-fg select-none",
          CHROME_MATERIAL,
          "transition-[left]",
          CHROME_TRANSITION,
        )}
      >
        <div data-tauri-drag-region="false" className="flex h-full shrink-0 items-center pl-3">
          <button
            type="button"
            onClick={handleToggleSidebar}
            aria-label={toggleLabel}
            aria-pressed={sidebarVisible && sidebarPinned}
            title={toggleLabel}
            className="flex h-8 w-8 items-center justify-center rounded-control text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
          >
            <SidebarGlyph name="sidebar" strokeWidth={1.7} className="h-[17px] w-[17px]" />
          </button>
          <span aria-hidden className="mx-2 h-4 w-px bg-line" />
        </div>

        <div className="hidden min-w-0 max-w-48 shrink truncate text-[13px] font-semibold tracking-[-0.01em] text-fg min-[1120px]:block">
          {t(resolveTitle(location.pathname))}
        </div>

        <div className="h-full min-w-3 flex-1" />

        {location.pathname === "/trash" && <TrashTitleBarMeta />}

        <div data-tauri-drag-region="false" className="flex h-full shrink-0 items-stretch">
          <button
            type="button"
            className="titlebar-button flex w-12 items-center justify-center rounded-none text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
            onClick={() => void appWindow?.minimize().catch(() => {})}
            aria-label={t("titlebar.minimize")}
            title={t("titlebar.minimize")}
          >
            <WindowControlIcon kind="minimize" />
          </button>
          <button
            type="button"
            className="titlebar-button flex w-12 items-center justify-center rounded-none text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
            onClick={handleToggleMaximize}
            aria-label={isMaximized ? t("titlebar.restore") : t("titlebar.maximize")}
            title={isMaximized ? t("titlebar.restore") : t("titlebar.maximize")}
          >
            <WindowControlIcon kind="maximize" maximized={isMaximized} />
          </button>
          <button
            type="button"
            className="titlebar-button flex w-12 items-center justify-center rounded-none text-fg-secondary transition-colors duration-150 hover:bg-[#e5484d] hover:text-white"
            onClick={() => void appWindow?.close().catch(() => {})}
            aria-label={t("titlebar.close")}
            title={t("titlebar.close")}
          >
            <WindowControlIcon kind="close" />
          </button>
        </div>
      </header>

      {/* Fixed to viewport centre so sidebar width animation never moves it. */}
      <TitleBarSearch visible={isTitleBarSearchRoute(location.pathname)} />
    </>
  );
}
