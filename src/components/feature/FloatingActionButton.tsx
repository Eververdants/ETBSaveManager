import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

const ACTIONS = [
  { action: "search", icon: ["fas", "search"], labelKey: "floatingButton.searchArchive" },
  { action: "refresh", icon: ["fas", "arrow-rotate-right"], labelKey: "floatingButton.refreshList" },
  { action: "folder", icon: ["fas", "folder"], labelKey: "floatingButton.openFolder" },
  { action: "multi-select", icon: ["fas", "list"], labelKey: "floatingButton.multiSelectDelete" },
] as const;

export default function FloatingActionButton() {
  const { t } = useI18n();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  if (location.pathname !== "/") return null;

  const trigger = (action: string) => {
    window.dispatchEvent(new CustomEvent("fab-action", { detail: { action } }));
    setOpen(false);
  };

  return (
    <div
      className="fixed right-6 bottom-6 z-[80] flex flex-col items-end gap-2.5"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <div className="flex flex-col items-end gap-2.5">
        {ACTIONS.map((item, index) => (
          <button
            key={item.action}
            type="button"
            onClick={() => trigger(item.action)}
            style={{ transitionDelay: open ? `${index * 35}ms` : "0ms" }}
            className={cn(
              "flex items-center gap-2.5 rounded-pill border border-line bg-glass py-2 pr-4 pl-2 text-fg-secondary shadow-card backdrop-blur-2xl transition-all duration-200 hover:text-fg hover:shadow-card-hover",
              open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0",
            )}
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-pill bg-surface-2 text-xs">
              <Icon icon={item.icon as unknown as [string, string]} />
            </span>
            <span className="text-xs font-medium whitespace-nowrap">{t(item.labelKey)}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t("floatingButton.scrollHint")}
        className={cn(
          "flex h-14 w-14 items-center justify-center rounded-full bg-primary text-lg text-white shadow-glass transition-all duration-300 hover:scale-105 hover:bg-primary-hover",
          open && "rotate-45",
        )}
      >
        <Icon icon={["fas", "plus"]} />
      </button>
    </div>
  );
}
