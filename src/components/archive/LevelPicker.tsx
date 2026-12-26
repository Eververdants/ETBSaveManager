import { useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { ENDING_LEVELS, ENDINGS_CONFIG } from "@/data/endingsData";
import { getLevelImage } from "@/utils/levelUtils";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

export interface LevelPickerProps {
  selected: string | null;
  onSelect: (levelKey: string) => void;
  showEndingTabs?: boolean;
}

export default function LevelPicker({ selected, onSelect, showEndingTabs = true }: LevelPickerProps) {
  const { t } = useI18n();
  const [ending, setEnding] = useState(0);
  const [query, setQuery] = useState("");

  const levels = useMemo(() => {
    const source = showEndingTabs ? (ENDING_LEVELS[ending] ?? []) : (ENDING_LEVELS[0] ?? []);
    const q = query.trim().toLowerCase();
    return source.filter((key) => {
      if (!q) return true;
      const label = t(`LevelName_Display.${key}`, key).toLowerCase();
      return key.toLowerCase().includes(q) || label.includes(q);
    });
  }, [ending, query, showEndingTabs, t]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {showEndingTabs && (
        <div className="flex flex-wrap gap-2">
          {ENDINGS_CONFIG.map((cfg) => (
            <button
              key={cfg.id}
              type="button"
              onClick={() => setEnding(cfg.id)}
              className={cn(
                "rounded-pill px-4 py-2 text-xs font-medium transition",
                ending === cfg.id
                  ? "bg-primary text-white shadow-card"
                  : "border border-line bg-surface text-fg-secondary hover:bg-surface-hover hover:text-fg",
              )}
            >
              {t(`createArchive.endings.${cfg.labelKey}`)}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 rounded-pill border border-line bg-surface px-4 py-2">
        <Icon icon={Search} className="text-xs text-fg-tertiary" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("createArchive.levelSearchPlaceholder")}
          className="flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-tertiary"
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} className="text-xs text-fg-tertiary hover:text-fg">
            <Icon icon={X} />
          </button>
        )}
      </div>

      {levels.length === 0 ? (
        <div className="py-12 text-center text-sm text-fg-tertiary">{t("createArchive.levelSearchEmpty")}</div>
      ) : (
        <div className="grid max-h-[52vh] grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3 overflow-y-auto pr-1 pb-1">
          {levels.map((levelKey) => {
            const active = selected === levelKey;
            return (
              <button
                key={levelKey}
                type="button"
                onClick={() => onSelect(levelKey)}
                className={cn(
                  "group relative overflow-hidden rounded-group border text-left shadow-card transition-all duration-200 hover:-translate-y-0.5",
                  active ? "border-primary ring-2 ring-primary/40" : "border-line bg-surface hover:border-primary/40",
                )}
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-surface-2">
                  <img
                    src={getLevelImage(levelKey)}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.opacity = "0.25";
                    }}
                  />
                  {active && (
                    <span className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[10px] text-white shadow">
                      <Icon icon={Check} />
                    </span>
                  )}
                </div>
                <div className="truncate px-3 py-2.5 text-xs font-medium text-fg">
                  {t(`LevelName_Display.${levelKey}`, levelKey)}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
