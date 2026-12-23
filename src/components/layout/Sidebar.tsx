import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { bottomMenuItems, topMenuItems } from "@/config/sidebarMenu";
import { useAppStore } from "@/stores/appStore";
import { useArchiveStore } from "@/stores/archiveStore";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/lib/utils";
import SidebarGlyph from "./SidebarGlyph";
import { CHROME_MATERIAL, CHROME_TRANSITION, SIDEBAR_LAYOUT, TITLEBAR_HEIGHT } from "./chromeLayout";
import type { MenuConfig } from "@/types/ui";

export { SIDEBAR_LAYOUT } from "./chromeLayout";

function resolveActiveRoute(pathname: string): string | null {
  if (pathname.startsWith("/create-archive") || pathname.startsWith("/quick-create-archive")) return null;
  if (pathname.startsWith("/settings")) return "Settings";
  if (pathname.startsWith("/mods")) return "Mods";
  if (pathname.startsWith("/trash")) return "Trash";
  if (pathname.startsWith("/about")) return "About";
  return "Home";
}

function formatCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}

/** Full-height macOS-style source list sharing TitleBar's material. */
export default function Sidebar() {
  const { t } = useI18n();
  const location = useLocation();

  const titleBarVisible = useAppStore((s) => s.titleBarVisible);
  const pinned = useAppStore((s) => s.sidebarPinned);
  const setPinned = useAppStore((s) => s.setSidebarPinned);

  const archiveCount = useArchiveStore((s) => s.archives.length);
  const [trashCount, setTrashCount] = useState<number | null>(null);

  const expanded = pinned;
  const activeRoute = resolveActiveRoute(location.pathname);
  const navItems = topMenuItems.filter((item) => !item.accent);
  const systemItems = bottomMenuItems;

  useEffect(() => {
    let cancelled = false;
    tauriArchiveAdapter
      .loadTrashedArchives()
      .then((result) => {
        if (cancelled) return;
        if (result.success && result.data) setTrashCount(result.data.length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  const getBadge = (item: MenuConfig): number | null => {
    if (item.route === "Home") return archiveCount > 0 ? archiveCount : null;
    if (item.route === "Trash") return trashCount && trashCount > 0 ? trashCount : null;
    return null;
  };

  const renderItem = (item: MenuConfig) => {
    const active = activeRoute === item.route;
    const label = t(item.textKey);
    const badge = getBadge(item);

    return (
      <Link
        key={item.id}
        to={item.to}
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
            active ? "text-primary" : "text-fg-tertiary group-hover/item:text-fg-secondary",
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
      style={{ width: expanded ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed, top: 0 }}
      className={cn(
        "fixed bottom-0 left-0 z-[95] flex flex-col overflow-hidden border-r border-line",
        CHROME_MATERIAL,
        "transition-[width]",
        CHROME_TRANSITION,
      )}
    >
      <div data-tauri-drag-region="deep" className="relative shrink-0 px-2.5" style={{ height: TITLEBAR_HEIGHT }}>
        {expanded ? (
          <Link
            to="/"
            className="group/brand relative flex h-full items-center rounded-[8px] pr-2 transition-colors duration-150 hover:bg-fg/[0.035]"
          >
            <img
              src="/app-icon.png"
              alt=""
              draggable={false}
              className="ml-[9px] h-[26px] w-[26px] shrink-0 rounded-[6px] object-cover shadow-[0_1px_3px_rgba(0,0,0,0.14)] ring-1 ring-fg/10"
            />
            <span className="ml-[6px] truncate text-[12.5px] font-semibold tracking-[-0.01em] text-fg">
              {t("app.name")}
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

      <nav aria-label={t("sidebar.navigation")} className="min-h-0 flex-1 overflow-y-auto px-2.5 pt-2 pb-3">
        <div className="flex flex-col gap-[2px]">{navItems.map(renderItem)}</div>
      </nav>

      <div className="shrink-0 border-t border-line px-2.5 pt-2 pb-2.5">
        <div className="flex flex-col gap-[2px]">{systemItems.map(renderItem)}</div>
      </div>
    </aside>
  );
}
