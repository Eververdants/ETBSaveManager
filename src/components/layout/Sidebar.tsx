import { useLocation, useNavigate } from "react-router-dom";
import { topMenuItems, bottomMenuItems } from "@/config/sidebarMenu";
import { useAppStore } from "@/stores/appStore";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";
import type { MenuConfig } from "@/types/ui";

export default function Sidebar() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const expanded = useAppStore((s) => s.sidebarExpanded);
  const setExpanded = useAppStore((s) => s.setSidebarExpanded);
  const titleBarVisible = useAppStore((s) => s.titleBarVisible);

  const activeRoute = (() => {
    const path = location.pathname;
    if (path.startsWith("/select-create-mode") || path.startsWith("/create-archive") || path.startsWith("/quick-create-archive")) {
      return "CreateArchive";
    }
    if (path.startsWith("/settings")) return "Settings";
    if (path.startsWith("/mods")) return "Mods";
    if (path.startsWith("/trash")) return "Trash";
    if (path.startsWith("/about")) return "About";
    return "Home";
  })();

  const handleClick = (item: MenuConfig) => {
    window.dispatchEvent(new CustomEvent("sidebar-action", { detail: { action: item.action, item } }));
    navigate(item.route === "Home" ? "/" : `/${item.route.toLowerCase()}`);
  };

  const renderItems = (items: MenuConfig[]) =>
    items.map((item) => {
      const active = activeRoute === item.route;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => handleClick(item)}
          className={cn(
            "group flex h-11 w-full items-center gap-3 rounded-tile px-3 text-sm transition-colors duration-200",
            active
              ? "bg-[color-mix(in_srgb,var(--primary)_16%,transparent)] font-medium text-fg"
              : "text-fg-secondary hover:bg-surface-hover hover:text-fg",
          )}
          title={t(item.textKey)}
        >
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-pill text-[15px] transition",
              active ? "bg-primary text-white shadow-card" : "text-fg-secondary group-hover:text-fg",
            )}
          >
            <Icon icon={item.icon} />
          </span>
          <span
            className={cn(
              "whitespace-nowrap transition-opacity duration-200",
              expanded ? "opacity-100" : "pointer-events-none opacity-0",
            )}
          >
            {t(item.textKey)}
          </span>
        </button>
      );
    });

  return (
    <aside
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      className={cn(
        "fixed bottom-3 left-3 z-[90] flex flex-col rounded-sheet border border-line bg-sidebar p-2.5 shadow-glass backdrop-blur-2xl transition-[width,top] duration-300 ease-out",
        expanded ? "w-[204px]" : "w-[54px]",
      )}
      style={{ top: titleBarVisible ? 49 : 12 }}
    >
      <nav className="flex flex-1 flex-col justify-between gap-2">
        <div className="flex flex-col gap-1.5">{renderItems(topMenuItems)}</div>
        <div className="flex flex-col gap-1.5 border-t border-line pt-2">{renderItems(bottomMenuItems)}</div>
      </nav>
    </aside>
  );
}
