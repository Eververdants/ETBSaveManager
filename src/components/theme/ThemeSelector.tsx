import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/loader";
import { THEME_COLORS, THEME_ORDER, useThemeStore } from "@/styles/themeStore";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

export default function ThemeSelector({
  value,
  onChange,
}: {
  value?: string | null;
  onChange?: (themeId: string) => void;
}) {
  const { t } = useI18n();
  const storeTheme = useThemeStore((s) => s.currentThemeId);
  const setTheme = useThemeStore((s) => s.setTheme);
  const current = value ?? storeTheme ?? "light";
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateArrows = () => {
    const el = scrollRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 2);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  };

  useEffect(() => {
    updateArrows();
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(updateArrows);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const select = async (id: string) => {
    onChange?.(id);
    await setTheme(id);
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={t("common.scrollLeft")}
        onClick={() => scrollRef.current?.scrollBy({ left: -224, behavior: "smooth" })}
        className={cn(
          "absolute top-1/2 left-0 z-10 flex h-8 w-8 -translate-x-3 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-glass text-fg-secondary shadow-card transition",
          canLeft ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <Icon icon={["fas", "chevron-left"]} className="h-3 w-3" />
      </button>
      <div
        ref={scrollRef}
        onScroll={updateArrows}
        className="flex gap-3 overflow-x-auto scroll-smooth px-1 py-2"
      >
        {THEME_ORDER.map((id) => {
          const colors = THEME_COLORS[id];
          const active = current === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => void select(id)}
              className={cn(
                "group flex w-[104px] shrink-0 flex-col items-center gap-2 rounded-panel border p-2.5 transition-all duration-200",
                active
                  ? "border-primary bg-[color-mix(in_srgb,var(--primary)_12%,transparent)] shadow-card"
                  : "border-line bg-surface/60 hover:border-primary/40 hover:bg-surface",
              )}
            >
              <div
                className="relative h-[62px] w-full overflow-hidden rounded-tile shadow-inner"
                style={{ background: colors.bg }}
              >
                <div className="absolute inset-y-0 left-0 w-[18%]" style={{ background: colors.sidebar }} />
                <div
                  className="absolute top-0 right-0 left-[18%] h-[22%]"
                  style={{ background: colors.header }}
                />
                <div
                  className="absolute top-[30%] right-[12%] bottom-[14%] left-[28%] rounded-[8px]"
                  style={{ background: colors.card }}
                />
                <div
                  className="absolute bottom-[8%] left-[28%] h-[10%] w-[26%] rounded-full"
                  style={{ background: colors.accent }}
                />
              </div>
              <span
                className={cn(
                  "text-xs font-medium transition",
                  active ? "text-fg" : "text-fg-secondary group-hover:text-fg",
                )}
              >
                {t(`common.${id}`, id)}
              </span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-label={t("common.scrollRight")}
        onClick={() => scrollRef.current?.scrollBy({ left: 224, behavior: "smooth" })}
        className={cn(
          "absolute top-1/2 right-0 z-10 flex h-8 w-8 translate-x-3 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-glass text-fg-secondary shadow-card transition",
          canRight ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <Icon icon={["fas", "chevron-right"]} className="h-3 w-3" />
      </button>
    </div>
  );
}
