import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { bottomMenuItems, topMenuItems } from "@/config/sidebarMenu";
import { useAppStore } from "@/stores/appStore";
import { useArchiveStore } from "@/stores/archiveStore";
import { useTrashStore } from "@/stores/trashStore";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/utils/ui/format";
import SidebarGlyph from "./SidebarGlyph";
import { CHROME_MATERIAL, CHROME_TRANSITION, SIDEBAR_LAYOUT, TITLEBAR_HEIGHT } from "./chromeLayout";
import type { MenuConfig } from "@/types";

export { SIDEBAR_LAYOUT } from "./chromeLayout";

function resolveActiveRoute(pathname: string): string | null {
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

/** Full-height macOS-style source list sharing TitleBar's material. */
export default function Sidebar() {
  const { t } = useI18n();
  const location = useLocation();

  const titleBarVisible = useAppStore((s) => s.titleBarVisible);
  const pinned = useAppStore((s) => s.sidebarPinned);
  const setPinned = useAppStore((s) => s.setSidebarPinned);

  const archiveCount = useArchiveStore((s) => s.archives.length);
  const [trashCount, setTrashCount] = useState<number | null>(null);
  const sharedTrashCount = useTrashStore((s) => (s.loadedOnce ? s.items.length : null));
  const effectiveTrashCount = sharedTrashCount ?? trashCount;

  const expanded = pinned;
  const activeRoute = resolveActiveRoute(location.pathname);
  const accentItem = topMenuItems.find((item) => item.accent);
  const navItems = topMenuItems.filter((item) => !item.accent);
  const systemItems = bottomMenuItems;

  // The badge only needs one authoritative count when the sidebar mounts;
  // afterwards the shared trash store keeps it in sync (the Trash page loads
  // into that store, and every trash mutation updates it).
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
  }, []);

  const getBadge = (item: MenuConfig): number | null => {
    if (item.route === "Home") return archiveCount > 0 ? archiveCount : null;
    if (item.route === "Trash") return effectiveTrashCount && effectiveTrashCount > 0 ? effectiveTrashCount : null;
    return null;
  };

  const renderItem = (item: MenuConfig, accent = false) => {
    const active = !accent && activeRoute === item.route;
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
          "group/item relative flex h-8 w-full items-center overflow-hidden rounded-control text-[13px] transition-colors duration-150",
          accent
            ? "bg-primary font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.14)] hover:bg-primary-hover"
            : active
              ? "bg-[color-mix(in_srgb,var(--primary)_13%,transparent)] font-semibold text-fg"
              : "font-medium text-fg-secondary hover:bg-fg/[0.05] hover:text-fg",
        )}
      >
        <span
          className={cn(
            "pointer-events-none absolute top-1/2 left-3 flex h-4 w-4 -translate-y-1/2 items-center justify-center transition-colors duration-150",
            accent ? "text-white" : active ? "text-primary" : "text-fg-tertiary group-hover/item:text-fg-secondary",
          )}
        >
          <SidebarGlyph name={item.glyph ?? "archives"} strokeWidth={active ? 2 : 1.75} className="h-4 w-4" />
        </span>

        <span
          aria-hidden={!expanded}
          className={cn(
            "pointer-events-none absolute inset-y-0 left-9 flex items-center overflow-hidden whitespace-nowrap transition-opacity duration-150",
            expanded ? "opacity-100" : "opacity-0",
            badge !== null ? "right-10" : "right-3",
          )}
        >
          <span className="truncate">{label}</span>
        </span>
        {badge !== null && (
          <span
            aria-hidden={!expanded}
            className={cn(
              "pointer-events-none absolute top-1/2 right-3 flex h-4 min-w-4 -translate-y-1/2 items-center justify-center rounded-full px-1 text-center text-[10px] leading-none font-semibold tabular-nums transition-opacity duration-150",
              expanded ? "opacity-100" : "opacity-0",
              active ? "bg-primary/15 text-primary" : "bg-fg/[0.07] text-fg-tertiary",
            )}
          >
            {formatCount(badge)}
          </span>
        )}
      </Link>
    );
  };

  return (
    <aside
      aria-label={t("sidebar.navigation")}
      style={{ width: expanded ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed, top: 0 }}
      className={cn(
        "fixed bottom-0 left-0 z-[95] flex flex-col overflow-hidden",
        CHROME_MATERIAL,
        "transition-[width]",
        CHROME_TRANSITION,
      )}
    >
      <div data-tauri-drag-region="deep" className="relative shrink-0" style={{ height: TITLEBAR_HEIGHT }}>
        <Link
          to="/"
          onClick={(e) => {
            if (!expanded) {
              e.preventDefault();
              setPinned(true);
            }
          }}
          title={expanded ? undefined : t("titlebar.expandSidebar")}
          aria-label={expanded ? undefined : t("titlebar.expandSidebar")}
          className="relative flex h-full w-full cursor-default items-center"
        >
          {/* Anchored to window coordinates so expanding/collapsing never moves the icon. */}
          <img
            src="/app-icon.png"
            alt=""
            draggable={false}
            className="absolute top-1/2 left-5 h-6 w-6 -translate-y-1/2 rounded-control object-cover shadow-[0_1px_3px_rgba(0,0,0,0.14)] ring-1 ring-fg/10"
          />
          <span
            aria-hidden={!expanded}
            className={cn(
              "pointer-events-none absolute top-1/2 left-[52px] right-3 -translate-y-1/2 truncate text-[12.5px] font-semibold tracking-[-0.01em] text-fg transition-opacity duration-150",
              expanded ? "opacity-100" : "opacity-0",
            )}
          >
            {t("app.name")}
          </span>
        </Link>

        {!titleBarVisible && expanded && (
          <button
            type="button"
            onClick={() => setPinned(false)}
            title={t("titlebar.collapseSidebar")}
            aria-label={t("titlebar.collapseSidebar")}
            className="absolute top-1/2 right-3 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-control text-fg-tertiary hover:bg-fg/[0.06] hover:text-fg"
          >
            <SidebarGlyph name="sidebar" className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav aria-label={t("sidebar.navigation")} className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-3">
        {accentItem && <div className="mb-3">{renderItem(accentItem, true)}</div>}
        <div className="flex flex-col gap-1">{navItems.map((item) => renderItem(item))}</div>
      </nav>

      <div className="shrink-0 border-t border-line px-3 pt-3 pb-3">
        <div className="flex flex-col gap-1">{systemItems.map((item) => renderItem(item))}</div>
      </div>
    </aside>
  );
}
