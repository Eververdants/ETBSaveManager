import { useState } from "react";
import { Check, Search, X } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { ENDING_LEVELS, ENDINGS_CONFIG } from "@/data/endingsData";
import { getLevelImage } from "@/utils/archive/level";
import { resolveInitialEndingId } from "@/utils/archive/editState";
import { cn } from "@/utils/ui/format";
import Icon from "@/components/ui/Icon";
import SpringSegmentedControl from "@/components/ui/SpringSegmentedControl";

export interface LevelPickerProps {
  selected: string | null;
  onSelect: (levelKey: string) => void;
  showEndingTabs?: boolean;
}

export default function LevelPicker({ selected, onSelect, showEndingTabs = true }: LevelPickerProps) {
  const { t } = useI18n();
  const [ending, setEnding] = useState(() => resolveInitialEndingId(selected));
  const [query, setQuery] = useState("");

  // Derived directly on render so a locale switch refreshes the translated labels.
  const endingOptions = ENDINGS_CONFIG.map((cfg) => ({
    value: String(cfg.id),
    label: t(`createArchive.endings.${cfg.labelKey}`),
  }));

  const levels = (() => {
    const q = query.trim().toLowerCase();
    // A text query searches every route so players never have to guess the ending tab first.
    const source = q
      ? Array.from(new Set(Object.values(ENDING_LEVELS).flat()))
      : (ENDING_LEVELS[showEndingTabs ? ending : 0] ?? []);
    if (!q) return source;
    return source.filter((key) => {
      const label = t(`LevelName_Display.${key}`, key).toLowerCase();
      return key.toLowerCase().includes(q) || label.includes(q);
    });
  })();

  return (
    <div className="flex flex-col gap-4">
      {showEndingTabs && (
        <SpringSegmentedControl
          label={t("createArchive.selectLevelTitle")}
          options={endingOptions}
          value={String(ending)}
          onChange={(value) => setEnding(Number(value))}
          className="w-full sm:max-w-xl"
        />
      )}

      <div className="flex h-10 items-center gap-2 rounded-control bg-fg/[0.05] pr-2 pl-3 transition-[background-color,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] focus-within:bg-elevated focus-within:ring-2 focus-within:ring-primary/25">
        <Icon icon={Search} className="h-4 w-4 text-fg-tertiary" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("createArchive.levelSearchPlaceholder")}
          className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-tertiary"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={t("inventory.clearSearch")}
            className="flex h-8 w-8 items-center justify-center rounded-control text-fg-tertiary transition-colors hover:bg-fg/[0.06] hover:text-fg"
          >
            <Icon icon={X} className="h-4 w-4" />
          </button>
        )}
      </div>

      {levels.length === 0 ? (
        <div className="flex min-h-40 items-center justify-center rounded-surface bg-fg/[0.03] px-4 py-8 text-sm text-fg-tertiary">
          {t("createArchive.levelSearchEmpty")}
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-4">
          {levels.map((levelKey) => {
            const active = selected === levelKey;
            return (
              <button
                key={levelKey}
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(levelKey)}
                className={cn(
                  "group relative overflow-hidden rounded-surface bg-surface text-left transition-[transform,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-1 active:scale-[0.98]",
                  active
                    ? "shadow-[inset_0_0_0_2px_var(--color-primary),0_8px_24px_-10px_rgba(0,0,0,0.18)]"
                    : "shadow-[0_2px_12px_rgba(0,0,0,0.05)] hover:shadow-[0_12px_28px_-10px_rgba(0,0,0,0.18)]",
                )}
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-surface-2">
                  <img
                    src={getLevelImage(levelKey)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-105"
                    onError={(e) => {
                      e.currentTarget.style.opacity = "0.2";
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className={cn("truncate text-xs font-medium", active ? "text-primary" : "text-fg")}>
                    {t(`LevelName_Display.${levelKey}`, levelKey)}
                  </span>
                  <span
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform] duration-200",
                      active
                        ? "scale-100 bg-primary text-white"
                        : "scale-90 bg-fg/[0.06] text-transparent group-hover:bg-fg/[0.12]",
                    )}
                  >
                    <Icon icon={Check} className="h-3 w-3" strokeWidth={2.4} />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
