import { useState } from "react";
import { Check, PanelLeft, Plus } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { THEME_COLORS, THEME_ORDER, useThemeStore } from "@/styles/themeStore";
import Switch from "@/components/ui/Switch";
import Icon from "@/components/ui/Icon";
import { cn } from "@/lib/utils";

const DARK_THEMES = new Set(["dark", "ocean", "forest", "sunset", "lavender", "rose"]);

function readableInk(hex: string): string {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.62 ? "#1c1c1e" : "#ffffff";
}

const NAV_BARS = [16, 12, 14, 10];

export default function ThemeStudio({
  sidebarPinned,
  onSidebarPinnedChange,
}: {
  sidebarPinned: boolean;
  onSidebarPinnedChange: (pinned: boolean) => void;
}) {
  const { t } = useI18n();
  const currentThemeId = useThemeStore((s) => s.currentThemeId);
  const setTheme = useThemeStore((s) => s.setTheme);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const activeId = currentThemeId ?? "light";
  const shownId = previewId ?? activeId;
  const colors = THEME_COLORS[shownId] ?? THEME_COLORS.light;
  const isDark = DARK_THEMES.has(shownId);
  const fg = isDark ? "#f4f5f7" : "#1f1d1a";
  const accentInk = readableInk(colors.accent);

  return (
    <section className="rounded-sheet bg-surface p-3 shadow-[0_8px_32px_rgba(0,0,0,0.06)]">
      <div className="grid grid-cols-1 items-start gap-3 min-[960px]:grid-cols-12">
        {/* Live miniature window — 12px radius inside 24px card with 12px padding */}
        <div className="min-[960px]:col-span-7">
          <div className="mb-2 flex h-6 items-center justify-between px-1">
            <span className="text-xs leading-4 font-medium text-fg-tertiary">{t("settings.preview")}</span>
            <span className="flex items-center gap-2 text-xs leading-4 font-semibold text-fg">
              <span className="h-2 w-2 rounded-full" style={{ background: colors.accent }} />
              {t(`common.${shownId}`, shownId)}
            </span>
          </div>

          <div
            className="flex h-60 flex-col overflow-hidden rounded-group shadow-[0_12px_32px_-8px_rgba(0,0,0,0.28)] transition-colors duration-300"
            style={{ background: colors.bg, color: fg }}
          >
            {/* Mini titlebar */}
            <div
              className="flex h-8 items-center justify-between px-3 transition-colors duration-300"
              style={{ background: colors.header }}
            >
              <div className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#ff5f57]" />
                <span className="h-2 w-2 rounded-full bg-[#febc2e]" />
                <span className="h-2 w-2 rounded-full bg-[#28c840]" />
              </div>
              <div
                className="h-4 w-32 rounded-pill"
                style={{ background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)" }}
              />
              <div className="flex items-center gap-2 opacity-40">
                <span className="h-2 w-2 rounded-full bg-current" />
                <span className="h-2 w-2 rounded-mark border border-current" />
              </div>
            </div>

            <div className="flex min-h-0 flex-1">
              {/* Mini sidebar — animates live with sidebarPinned */}
              <div
                className="shrink-0 overflow-hidden py-2 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
                style={{
                  width: sidebarPinned ? "27%" : "13%",
                  background: colors.sidebar,
                  paddingLeft: 8,
                  paddingRight: 8,
                }}
              >
                <div
                  className="mb-2 flex h-6 items-center justify-center gap-1 overflow-hidden rounded-mark px-1 transition-colors duration-300"
                  style={{ background: colors.accent, color: accentInk }}
                >
                  <Icon icon={Plus} className="h-3 w-3 shrink-0" strokeWidth={2.4} />
                  <span
                    className={cn(
                      "h-1 w-10 rounded-pill bg-current transition-opacity duration-200",
                      sidebarPinned ? "opacity-80" : "w-0 opacity-0",
                    )}
                  />
                </div>
                {NAV_BARS.map((barWidth, index) => (
                  <div
                    key={index}
                    className={cn("mb-1 flex h-6 items-center gap-2 overflow-hidden rounded-mark px-2 last:mb-0")}
                    style={
                      index === 0 ? { background: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)" } : undefined
                    }
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-mark"
                      style={{ background: index === 0 ? colors.accent : fg, opacity: index === 0 ? 1 : 0.35 }}
                    />
                    <span
                      className={cn(
                        "h-1 shrink-0 rounded-pill bg-current transition-all duration-300",
                        sidebarPinned ? "opacity-45" : "w-0 opacity-0",
                      )}
                      style={{ width: sidebarPinned ? barWidth * 2 : 0 }}
                    />
                  </div>
                ))}
              </div>

              {/* Mini archive canvas */}
              <div className="relative flex min-w-0 flex-1 flex-col p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="h-2 w-20 rounded-pill" style={{ background: fg, opacity: 0.8 }} />
                    <div className="mt-2 h-1 w-12 rounded-pill" style={{ background: fg, opacity: 0.25 }} />
                  </div>
                  <div
                    className="flex h-6 items-center rounded-control px-3 text-xs leading-4 font-semibold transition-colors duration-300"
                    style={{ background: colors.accent, color: accentInk }}
                  >
                    +
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3">
                  {[
                    { src: "/images/ETB/Level0.webp", label: "Level 0" },
                    { src: "/images/ETB/L_AfterParty.webp", label: "Afterparty" },
                  ].map((card) => (
                    <div
                      key={card.label}
                      className="relative h-24 overflow-hidden rounded-control shadow-[0_4px_12px_rgba(0,0,0,0.12)] transition-colors duration-300"
                      style={{ background: colors.card }}
                    >
                      <img
                        src={card.src}
                        alt=""
                        draggable={false}
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          e.currentTarget.style.opacity = "0";
                        }}
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2 pt-6 pb-2">
                        <p className="truncate text-xs leading-4 font-semibold text-white">{card.label}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Mini floating dock */}
                <div
                  className="absolute bottom-3 left-1/2 flex h-6 -translate-x-1/2 items-center gap-2 rounded-pill px-3 shadow-lg backdrop-blur-md transition-colors duration-300"
                  style={{ background: isDark ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.8)" }}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: colors.accent }} />
                  <span className="h-2 w-2 rounded-full bg-current opacity-30" />
                  <span className="h-2 w-2 rounded-full bg-current opacity-30" />
                  <span className="h-2 w-2 rounded-full bg-current opacity-30" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Palette + live pin toggle */}
        <div className="min-[960px]:col-span-5">
          <div className="mb-2 flex h-6 items-center justify-between px-1">
            <span className="text-xs leading-4 font-semibold text-fg-secondary">{t("settings.theme")}</span>
            <span className="text-xs leading-4 text-fg-tertiary">{t(`common.${activeId}`, activeId)}</span>
          </div>

          <div className="grid grid-cols-2 gap-2" onMouseLeave={() => setPreviewId(null)}>
            {THEME_ORDER.map((id) => {
              const theme = THEME_COLORS[id];
              const active = id === activeId;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onMouseEnter={() => setPreviewId(id)}
                  onFocus={() => setPreviewId(id)}
                  onBlur={() => setPreviewId(null)}
                  onClick={() => void setTheme(id)}
                  className={cn(
                    "flex h-8 min-w-0 items-center gap-2 rounded-group px-2 text-left transition-colors duration-150",
                    active ? "bg-primary/12" : "hover:bg-fg/[0.05]",
                  )}
                  style={
                    active
                      ? { boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--primary) 32%, transparent)" }
                      : undefined
                  }
                >
                  <span className="flex h-4 w-8 shrink-0 overflow-hidden rounded-mark">
                    <span className="flex-1" style={{ background: theme.sidebar }} />
                    <span className="flex-1" style={{ background: theme.card }} />
                    <span className="flex-1" style={{ background: theme.accent }} />
                  </span>
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-xs leading-4",
                      active ? "font-semibold text-fg" : "font-medium text-fg-secondary",
                    )}
                  >
                    {t(`common.${id}`, id)}
                  </span>
                  {active && <Icon icon={Check} className="h-3 w-3 shrink-0 text-primary" strokeWidth={2.4} />}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex h-10 items-center justify-between gap-3 rounded-group bg-fg/[0.04] px-3">
            <span className="flex min-w-0 items-center gap-2 truncate text-xs leading-4 font-medium text-fg">
              <Icon icon={PanelLeft} className="h-4 w-4 text-fg-tertiary" />
              {t("settings.sidebarPinned")}
            </span>
            <Switch checked={sidebarPinned} onChange={onSidebarPinnedChange} label={t("settings.sidebarPinned")} />
          </div>
        </div>
      </div>
    </section>
  );
}
