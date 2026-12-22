import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { bottomMenuItems, topMenuItems } from "@/config/sidebarMenu";
import { APP_VERSION } from "@/config/version";
import { useAppStore } from "@/stores/appStore";
import { useArchiveStore } from "@/stores/archiveStore";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/lib/utils";
import SidebarGlyph from "./SidebarGlyph";
import type { MenuConfig } from "@/types/ui";

/**
 * Shared sidebar geometry. App uses these values to offset the main content
 * only when the sidebar is pinned — hover expansion overlays the page instead
 * of reflowing it.
 */
export const SIDEBAR_LAYOUT = {
  collapsed: 68,
  expanded: 252,
  edge: 12,
} as const;

const ITEM_EASE = "ease-[cubic-bezier(0.32,0.72,0,1)]";

type NavGroup = "cta" | "workspace" | "system";

interface PillState {
  top: number;
  height: number;
  group: NavGroup;
  /** Increments only when the selection jumps to another group, remounting the capsule for a fade-in. */
  seq: number;
  /** true = fade in at the new position (no travel), false = glide from the previous row. */
  enter: boolean;
}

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

export default function Sidebar() {
  const { t, locale } = useI18n();
  const location = useLocation();

  const titleBarVisible = useAppStore((s) => s.titleBarVisible);
  const expandedState = useAppStore((s) => s.sidebarExpanded);
  const pinned = useAppStore((s) => s.sidebarPinned);
  const setExpanded = useAppStore((s) => s.setSidebarExpanded);
  const setPinned = useAppStore((s) => s.setSidebarPinned);

  const archiveCount = useArchiveStore((s) => s.archives.length);
  const [trashCount, setTrashCount] = useState<number | null>(null);

  const asideRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const hoveredRef = useRef(false);
  const pillRef = useRef<PillState | null>(null);
  const pillSeqRef = useRef(0);

  const [pill, setPill] = useState<PillState | null>(null);

  const activeRoute = resolveActiveRoute(location.pathname);
  const expanded = expandedState || pinned;

  const accentItem = topMenuItems.find((item) => item.accent);
  const workspaceItems = topMenuItems.filter((item) => !item.accent);
  const systemItems = bottomMenuItems;

  // Restore pinned state on mount and release any transient hover expansion
  // when the sidebar unmounts.
  useEffect(() => {
    if (useAppStore.getState().sidebarPinned) setExpanded(true);
    return () => {
      if (!useAppStore.getState().sidebarPinned) {
        useAppStore.getState().setSidebarExpanded(false);
      }
    };
  }, [setExpanded]);

  // Keep the trash badge in sync with navigation (trash may change on Home
  // or inside the Trash view). Failures are silent — the badge is optional.
  useEffect(() => {
    let cancelled = false;
    tauriArchiveAdapter
      .loadTrashedArchives()
      .then((result) => {
        if (cancelled) return;
        if (result.success && result.data) setTrashCount(result.data.length);
      })
      .catch(() => {
        /* ignore: non-Tauri preview or backend unavailable */
      });
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  // Measure the active row. The capsule only glides between rows inside the
  // same group; crossing the gap between groups is a quiet fade-in instead.
  const measurePill = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    const activeEl = nav.querySelector<HTMLElement>('[data-nav-active="true"]');
    const group = activeEl?.dataset.navGroup as NavGroup | undefined;

    if (!activeEl || !group || group === "cta") {
      pillRef.current = null;
      setPill(null);
      return;
    }

    const navRect = nav.getBoundingClientRect();
    const itemRect = activeEl.getBoundingClientRect();
    const top = itemRect.top - navRect.top;
    const height = itemRect.height;

    const prev = pillRef.current;
    const sameGroup = prev !== null && prev.group === group;
    if (prev && sameGroup && prev.top === top && prev.height === height && !prev.enter) return;

    if (!sameGroup) pillSeqRef.current += 1;
    const next: PillState = {
      top,
      height,
      group,
      seq: sameGroup && prev ? prev.seq : pillSeqRef.current,
      enter: !sameGroup,
    };

    pillRef.current = next;
    setPill(next);
  }, []);

  useLayoutEffect(() => {
    measurePill();
  }, [measurePill, activeRoute, expanded, locale, archiveCount, trashCount, pinned]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measurePill());
    observer.observe(nav);
    return () => observer.disconnect();
  }, [measurePill]);

  const openSearch = useCallback(() => {
    if (activeRoute === "Home") {
      window.dispatchEvent(new CustomEvent("open-archive-search", { detail: { source: "sidebar", mode: "open" } }));
    } else {
      window.dispatchEvent(new CustomEvent("open-global-search"));
    }
  }, [activeRoute]);

  const handleMouseEnter = () => {
    hoveredRef.current = true;
    setExpanded(true);
  };

  const handleMouseLeave = () => {
    hoveredRef.current = false;
    if (!useAppStore.getState().sidebarPinned) setExpanded(false);
  };

  const handleFocusCapture = () => {
    setExpanded(true);
  };

  const handleBlurCapture = (event: FocusEvent<HTMLElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    if (!useAppStore.getState().sidebarPinned && !hoveredRef.current) {
      setExpanded(false);
    }
  };

  const togglePinned = () => {
    const next = !pinned;
    setPinned(next);
    if (next) {
      setExpanded(true);
    } else {
      const focusInside = asideRef.current?.contains(document.activeElement) ?? false;
      setExpanded(hoveredRef.current || focusInside);
    }
  };

  const handleNavigate = (item: MenuConfig) => {
    window.dispatchEvent(new CustomEvent("sidebar-action", { detail: { action: item.action, item } }));
  };

  const getBadge = (item: MenuConfig): number | null => {
    if (item.route === "Home") return archiveCount > 0 ? archiveCount : null;
    if (item.route === "Trash") return trashCount && trashCount > 0 ? trashCount : null;
    return null;
  };

  // Section headers keep a fixed height so expanding never shifts rows. When
  // collapsed they render nothing at all — no dots, dashes or stray marks.
  const renderSectionTitle = (textKey: string) => (
    <div aria-hidden={!expanded} className="mb-1 flex h-7 items-center pr-2.5 pl-[14px]">
      <span
        className={cn(
          "text-[11px] font-semibold whitespace-nowrap text-fg-tertiary transition-opacity duration-200",
          expanded ? "opacity-100" : "opacity-0",
        )}
      >
        {t(textKey)}
      </span>
    </div>
  );

  const renderItem = (item: MenuConfig, group: NavGroup) => {
    const active = activeRoute === item.route;
    const accent = Boolean(item.accent);
    const label = t(item.textKey);
    const badge = getBadge(item);

    return (
      <Link
        key={item.id}
        to={item.to}
        data-nav-active={active ? "true" : undefined}
        data-nav-group={group}
        onClick={() => handleNavigate(item)}
        aria-current={active ? "page" : undefined}
        aria-label={expanded ? undefined : label}
        className={cn(
          "group/item relative flex h-9 w-full items-center rounded-[10px] text-[13px] transition-[background-color,color,transform,filter,box-shadow] duration-200 active:scale-[0.98]",
          accent
            ? active
              ? "bg-fg font-semibold text-canvas shadow-[0_0_0_4px_color-mix(in_srgb,var(--primary)_22%,transparent)]"
              : "bg-fg font-semibold text-canvas shadow-[0_1px_2px_rgba(0,0,0,0.15)] hover:bg-fg/90"
            : active
              ? "font-semibold text-fg"
              : "font-medium text-fg-secondary hover:bg-fg/[0.04] hover:text-fg",
        )}
      >
        {/* Icon: anchored to the collapsed rail's centre line in both states,
            so expanding only reveals the label — the icon itself never moves. */}
        <span
          className={cn(
            "pointer-events-none absolute top-1/2 left-[14px] flex w-[18px] -translate-y-1/2 items-center justify-center transition-colors duration-150",
            accent ? "text-canvas" : active ? "text-primary" : "text-fg-tertiary group-hover/item:text-fg-secondary",
          )}
        >
          <SidebarGlyph
            name={item.glyph ?? "archives"}
            strokeWidth={accent ? 2 : 1.75}
            className={cn("h-[17px] w-[17px]", accent && "h-4 w-4")}
          />
        </span>

        <span
          aria-hidden={!expanded}
          className={cn(
            "pointer-events-none absolute inset-y-0 right-2.5 left-[42px] flex items-center gap-2 overflow-hidden text-left whitespace-nowrap transition-opacity duration-200",
            expanded ? "opacity-100 delay-75" : "opacity-0 delay-0",
          )}
        >
          <span className="truncate">{label}</span>
          {badge !== null && (
            <span
              className={cn(
                "ml-auto text-[11px] font-medium tabular-nums",
                accent ? "text-canvas/70" : active ? "text-primary" : "text-fg-tertiary",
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
      ref={asideRef}
      aria-label={t("sidebar.navigation")}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocusCapture={handleFocusCapture}
      onBlurCapture={handleBlurCapture}
      style={{
        top: titleBarVisible ? 49 : SIDEBAR_LAYOUT.edge,
        width: expanded ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed,
      }}
      className={cn(
        "fixed bottom-3 left-3 z-[90] flex flex-col overflow-hidden rounded-[30px] border border-line bg-[color-mix(in_srgb,var(--sidebar-bg)_82%,transparent)] p-2.5 backdrop-blur-2xl backdrop-saturate-150 transition-[width,top,border-color,box-shadow,background-color] duration-[320ms]",
        ITEM_EASE,
        expanded
          ? pinned
            ? "border-fg/[0.07] shadow-[0_18px_48px_-26px_rgba(0,0,0,0.28)]"
            : "border-fg/[0.08] shadow-[0_32px_80px_-28px_rgba(0,0,0,0.38),0_10px_28px_-14px_rgba(0,0,0,0.18)]"
          : "shadow-[0_18px_44px_-22px_rgba(0,0,0,0.30)]",
      )}
    >
      {/* Soft material sheen */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-white/[0.07] to-transparent" />
        <div className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
      </div>

      <div className="relative z-10 flex h-full min-h-0 flex-col">
        {/* Brand */}
        <Link
          to="/"
          onClick={() => handleNavigate(topMenuItems[0])}
          aria-label={expanded ? undefined : t("app.name")}
          className="group/brand relative flex h-10 w-full shrink-0 items-center overflow-hidden rounded-[10px] transition-colors duration-200 hover:bg-fg/[0.03]"
        >
          <img
            src="/app-icon.png"
            alt=""
            draggable={false}
            className="pointer-events-none absolute top-1/2 left-2 h-[30px] w-[30px] -translate-y-1/2 rounded-[9px] object-cover shadow-[0_1px_3px_rgba(0,0,0,0.12)] ring-1 ring-fg/10"
          />
          <span
            aria-hidden={!expanded}
            className={cn(
              "pointer-events-none absolute inset-y-0 right-2.5 left-[48px] flex flex-col justify-center overflow-hidden leading-none whitespace-nowrap transition-opacity duration-200",
              expanded ? "opacity-100 delay-75" : "opacity-0 delay-0",
            )}
          >
            <span className="block truncate text-[13px] font-semibold tracking-[-0.01em] text-fg">{t("app.name")}</span>
            <span className="mt-1 block truncate text-[10px] font-medium text-fg-tertiary">
              {t("sidebar.brandCaption")} · v{APP_VERSION}
            </span>
          </span>
        </Link>

        {/* Quick search — styled like a native sidebar search field */}
        <button
          type="button"
          onClick={openSearch}
          aria-label={expanded ? undefined : t("sidebar.quickSearch")}
          className="group/search mt-3 flex h-9 w-full shrink-0 items-center gap-2.5 rounded-[10px] bg-fg/[0.05] pr-2.5 pl-[14px] text-fg-tertiary transition-colors duration-200 hover:bg-fg/[0.08] hover:text-fg-secondary"
        >
          <span className="flex w-[18px] shrink-0 items-center justify-center">
            <SidebarGlyph name="search" strokeWidth={1.9} className="h-[13px] w-[13px]" />
          </span>
          {expanded && (
            <>
              <span className="min-w-0 flex-1 truncate text-left text-[13px] font-medium whitespace-nowrap">
                {t("sidebar.quickSearch")}
              </span>
              <span className="shrink-0 text-[10px] font-medium tracking-wide text-fg-tertiary/80">Ctrl F</span>
            </>
          )}
        </button>

        {/* Navigation */}
        <nav ref={navRef} aria-label={t("sidebar.navigation")} className="relative mt-3 flex min-h-0 flex-1 flex-col">
          {/* Selection capsule: glides within a group, fades in when jumping groups */}
          {pill && (
            <span
              key={`pill-${pill.seq}`}
              aria-hidden
              style={{ top: pill.top, height: pill.height }}
              className={cn(
                "pointer-events-none absolute right-0 left-0 rounded-[10px] bg-[color-mix(in_srgb,var(--primary)_12%,transparent)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--primary)_15%,transparent)]",
                pill.enter ? "animate-[sidebarPillIn_180ms_ease-out]" : "transition-[top,height] duration-300",
                !pill.enter && ITEM_EASE,
              )}
            />
          )}

          {accentItem && <div className="relative z-10 mb-2">{renderItem(accentItem, "cta")}</div>}

          <div className="relative z-10">
            {renderSectionTitle("sidebar.groupWorkspace")}
            <div className="flex flex-col gap-0.5">{workspaceItems.map((item) => renderItem(item, "workspace"))}</div>
          </div>

          <div className="relative z-10 mt-auto">
            {renderSectionTitle("sidebar.groupSystem")}
            <div className="flex flex-col gap-0.5">{systemItems.map((item) => renderItem(item, "system"))}</div>
          </div>
        </nav>

        {/* Footer: pin toggle */}
        <div className="mt-3 shrink-0 border-t border-line/80 pt-2">
          <button
            type="button"
            role="switch"
            aria-checked={pinned}
            aria-label={pinned ? t("sidebar.unpinSidebar") : t("sidebar.pinSidebar")}
            onClick={togglePinned}
            className="group/pin flex h-8 w-full items-center gap-2.5 rounded-[10px] pr-2.5 pl-[14px] transition-colors duration-200 hover:bg-fg/[0.04]"
          >
            <span className="flex w-[18px] shrink-0 items-center justify-center">
              <SidebarGlyph
                name="pin"
                className={cn(
                  "h-[13px] w-[13px] transition-colors duration-150",
                  pinned ? "text-primary" : "text-fg-tertiary",
                )}
              />
            </span>
            {expanded && (
              <>
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate text-left text-[12px] font-medium whitespace-nowrap",
                    pinned ? "text-fg" : "text-fg-secondary",
                  )}
                >
                  {pinned ? t("sidebar.pinned") : t("sidebar.pinSidebar")}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "relative h-4 w-[26px] shrink-0 rounded-full transition-colors duration-200",
                    pinned ? "bg-primary" : "bg-fg/15",
                  )}
                >
                  <span
                    className={cn(
                      "absolute top-0.5 h-3 w-3 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.25)] transition-all duration-200",
                      pinned ? "left-3" : "left-0.5",
                    )}
                  />
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}
