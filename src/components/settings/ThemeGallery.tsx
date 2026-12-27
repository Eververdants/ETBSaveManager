import { Check } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { THEME_COLORS, THEME_ORDER, useThemeStore } from "@/styles/themeStore";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

export default function ThemeGallery() {
  const { t } = useI18n();
  const currentThemeId = useThemeStore((s) => s.currentThemeId);
  const setTheme = useThemeStore((s) => s.setTheme);
  const current = currentThemeId ?? "light";

  return (
    <div className="grid grid-cols-2 gap-3 min-[880px]:grid-cols-3 min-[1120px]:grid-cols-5">
      {THEME_ORDER.map((id) => {
        const colors = THEME_COLORS[id];
        const active = current === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => void setTheme(id)}
            className={cn(
              "group flex min-w-0 flex-col rounded-group p-1 text-left transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98]",
              active ? "bg-transparent" : "hover:bg-fg/[0.04]",
            )}
          >
            <span
              className="relative aspect-[16/10] w-full overflow-hidden rounded-control transition-shadow duration-200"
              style={{
                background: `radial-gradient(circle at 82% 24%, ${colors.accent}40 0%, transparent 52%), ${colors.bg}`,
                boxShadow: active
                  ? "0 0 0 2px var(--primary), 0 4px 12px rgba(0,0,0,0.12)"
                  : "0 2px 8px rgba(0,0,0,0.07)",
              }}
            >
              <span className="absolute inset-y-0 left-0 w-[22%]" style={{ background: colors.sidebar }} />
              <span
                className="absolute top-[24%] right-[10%] h-[48%] w-[64%] rounded-control shadow-[0_2px_8px_rgba(0,0,0,0.08)]"
                style={{ background: colors.card }}
              />
              <span
                className="absolute bottom-[12%] left-[34%] h-1 w-[28%] rounded-pill"
                style={{ background: colors.accent }}
              />
              {active && (
                <span className="absolute top-2 right-2 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-white shadow">
                  <Icon icon={Check} className="h-3 w-3" strokeWidth={2.4} />
                </span>
              )}
            </span>
            <span
              className={cn(
                "mt-1 w-full truncate px-1 py-1 text-xs leading-4 transition-colors",
                active ? "font-semibold text-fg" : "font-medium text-fg-secondary group-hover:text-fg",
              )}
            >
              {t(`common.${id}`, id)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
