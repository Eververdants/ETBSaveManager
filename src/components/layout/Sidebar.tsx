import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { bottomMenuItems, topMenuItems } from "@/config/sidebarMenu";
import { APP_VERSION } from "@/config/version";
import { useAppStore } from "@/stores/appStore";
import { useArchiveStore } from "@/stores/archiveStore";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/lib/utils";
import SidebarGlyph from "./SidebarGlyph";
import { CHROME_MATERIAL, CHROME_TRANSITION, SIDEBAR_LAYOUT, TITLEBAR_HEIGHT } from "./chromeLayout";
import type { MenuConfig } from "@/types/ui";

export { SIDEBAR_LAYOUT } from "./chromeLayout";

function resolveActiveRoute(pathname: string): string {
  if (
    pathname.startsWith("/select-create-mode") ||
    pathname.startsWith("/create-archive") ||
    pathname.startsWith("/quick-create-archive")
  ) {
    return "CreateArchive";
  }
  if (pathname.startsWith("/settings")) return "Settings";
  if (pathname.startsWith("/mods")) return "Mods";
  if (pathname.startsWith("/trash")) return "Trash";
  if (pathname.startsWith("/about")) return "About";
  return "Home";
}

function formatCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}

/**
 * Full-height macOS-style source list. It shares its material with TitleBar and
 * meets the toolbar along a single continuous hairline — no floating card gap.
 */
export default function Sidebar() {
  const { t } = useI18n();
  const location = useLocation();

  const titleBarVisible = useAppStore((s) => s.titleBarVisible);
  const pinned = useAppStore((s) => s.sidebarPinned);
  const setExpanded = useAppStore((s) => s.setSidebarExpanded);
  const setPinned = useAppStore((s) => s.setSidebarPinned);

  const archiveCount = useArchiveStore((s) => s.archives.length);
  const [trashCount, setTrashCount] = useState<number | null>(null);

  const expanded = pinned;
  const activeRoute = resolveActiveRoute(location.pathname);
  const workspaceItems = topMenuItems;
  const systemItems = bottomMenuItems;

  // Keep the legacy expansion flag in sync for developer tooling.
  useEffect(() => {
    setExpanded(pinned);
  }, [pinned, setExpanded]);

  useEffect(() => {
    let cancelled = false;
    tauriArchiveAdapter
      .loadTrashedArchives()
      .then((result) => {
        if (cancelled) return;
        if (result.success && result.data) setTrashCount(result.data.length);
      })
      .catch(() => {
        /* Optional badge: backend may be unavailable in web preview. */
      });
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  const handleNavigate = useCallback((item: MenuConfig) => {
    window.dispatchEvent(new CustomEvent("sidebar-action", { detail: { action: item.action, item } }));
  }, []);

  const getBadge = (item: MenuConfig): number | null => {
    if (item.route === "Home") return archiveCount > 0 ? archiveCount : null;
    if (item.route === "Trash") return trashCount && trashCount > 0 ? trashCount : null;
    return null;
  };

  const renderSectionTitle = (textKey: string) => (
    <div aria-hidden={!expanded} className="mb-1 flex h-6 items-end pb-1 pl-[13px]">
      <span
        className={cn(
          "text-[11px] font-semibold tracking-[0.01em] whitespace-nowrap text-fg-tertiary transition-opacity duration-150",
          expanded ? "opacity-100" : "opacity-0",
        )}
      >
        {t(textKey)}
      </span>
    </div>
  );

  const renderItem = (item: MenuConfig) => {
    const active = activeRoute === item.route;
    const label = t(item.textKey);
    const badge = getBadge(item);

    return (
      <Link
        key={item.id}
        to={item.to}
        onClick={() => handleNavigate(item)}
        aria-current={active ? "page" : undefined}
        aria-label={expanded ? undefined : label}
        title={expanded ? undefined : label}
        className={cn(
          "group/item relative flex h-8 w-full items-center overflow-hidden rounded-[7px] text-[13px] transition-colors duration-150",
          active
            ? "bg-[color-mix(in_srgb,var(--primary)_13%,transparent)] font-semibold text-fg"
            : "font-medium text-fg-secondary hover:bg-fg/[0.05] hover:text-fg",
        )}
      >
        <span
          className={cn(
            "pointer-events-none absolute top-1/2 left-[13px] flex h-[18px] w-[18px] -translate-y-1/2 items-center justify-center transition-colors duration-150",
            active || item.accent ? "text-primary" : "text-fg-tertiary group-hover/item:text-fg-secondary",
          )}
        >
          <SidebarGlyph name={item.glyph ?? "archives"} strokeWidth={active ? 2 : 1.75} className="h-[16px] w-[16px]" />
        </span>

        <span
          aria-hidden={!expanded}
          className={cn(
            "pointer-events-none absolute inset-y-0 right-2.5 left-[41px] flex items-center gap-2 overflow-hidden whitespace-nowrap transition-[opacity,transform] duration-200",
            expanded ? "translate-x-0 opacity-100" : "-translate-x-1 opacity-0",
          )}
        >
          <span className="truncate">{label}</span>
          {badge !== null && (
            <span
              className={cn(
                "ml-auto min-w-5 rounded-full px-1.5 py-px text-center text-[10px] leading-4 font-semibold tabular-nums",
                active ? "bg-primary/15 text-primary" : "bg-fg/[0.07] text-fg-tertiary",
              )}
            >
              {formatCount(badge)}
            </span>
          )}
        </span>
      </Link>
    );
  };

  return (
    <aside
      aria-label={t("sidebar.navigation")}
      style={{
        width: expanded ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed,
        top: 0,
      }}
      className={cn(
        "fixed bottom-0 left-0 z-[95] flex flex-col overflow-hidden border-r border-line",
        CHROME_MATERIAL,
        "transition-[width]",
        CHROME_TRANSITION,
      )}
    >
      {/* Top 52px aligns with the toolbar baseline without cutting across the sidebar. */}
      <div
        data-tauri-drag-region="deep"
        className="relative h-[52px] shrink-0 px-2.5"
        style={{ height: TITLEBAR_HEIGHT }}
      >
        {expanded ? (
          <Link
            to="/"
            onClick={() => handleNavigate(topMenuItems[0])}
            title={t("app.name")}
            className="group/brand relative flex h-full items-center rounded-[8px] pr-2 transition-colors duration-150 hover:bg-fg/[0.035]"
          >
            <img
              src="/app-icon.png"
              alt=""
              draggable={false}
              className="ml-[9px] h-[26px] w-[26px] shrink-0 rounded-[6px] object-cover shadow-[0_1px_3px_rgba(0,0,0,0.14)] ring-1 ring-fg/10"
            />
            <span className="ml-[6px] flex min-w-0 flex-1 flex-col justify-center leading-none">
              <span className="block truncate text-[12.5px] font-semibold tracking-[-0.01em] text-fg">
                ETB Save Manager
              </span>
              <span className="mt-1 block truncate text-[10.5px] font-medium text-fg-tertiary">
                {t("sidebar.brandCaption")} · v{APP_VERSION}
              </span>
            </span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setPinned(true)}
            title={t("titlebar.expandSidebar")}
            aria-label={t("titlebar.expandSidebar")}
            className="flex h-full w-full items-center justify-center rounded-[8px] transition-colors duration-150 hover:bg-fg/[0.05]"
          >
            <img
              src="/app-icon.png"
              alt=""
              draggable={false}
              className="h-[26px] w-[26px] rounded-[6px] object-cover shadow-[0_1px_3px_rgba(0,0,0,0.14)] ring-1 ring-fg/10"
            />
          </button>
        )}

        {/* Escape hatch when the titlebar is hidden via developer settings. */}
        {!titleBarVisible && expanded && (
          <button
            type="button"
            onClick={() => setPinned(false)}
            title={t("titlebar.collapseSidebar")}
            aria-label={t("titlebar.collapseSidebar")}
            className="absolute top-1/2 right-3 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[7px] text-fg-tertiary hover:bg-fg/[0.06] hover:text-fg"
          >
            <SidebarGlyph name="sidebar" className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Workspace navigation */}
      <nav
        aria-label={t("sidebar.groupWorkspace")}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5 pt-1 pb-4"
      >
        {renderSectionTitle("sidebar.groupWorkspace")}
        <div className="flex flex-col gap-[2px]">{workspaceItems.map(renderItem)}</div>
      </nav>

      {/* System destinations stay anchored at the bottom. */}
      <div className="shrink-0 border-t border-line px-2.5 pt-2 pb-2.5">
        {renderSectionTitle("sidebar.groupSystem")}
        <div className="flex flex-col gap-[2px]">{systemItems.map(renderItem)}</div>
      </div>
    </aside>
  );
}
