import { useEffect, useMemo, useState } from "react";
import { Map as MapIcon, Search, X } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { ENDINGS_CONFIG } from "@/data/endingsData";
import { filterGalleryLevels, type GalleryRouteFilter } from "@/domain/archive/creation";
import { cn } from "@/utils/ui/format";
import Icon from "@/components/ui/Icon";
import SpringSegmentedControl from "@/components/ui/SpringSegmentedControl";
import { LevelGalleryCard } from "./LevelGalleryCard";

export interface LevelGalleryProps {
  multi: boolean;
  singleSelected: string | null;
  batchSelected: string[];
  onToggle: (levelKey: string) => void;
  onVisibleLevelsChange?: (levels: string[]) => void;
}

export function LevelGallery({
  multi,
  singleSelected,
  batchSelected,
  onToggle,
  onVisibleLevelsChange,
}: LevelGalleryProps) {
  const { t } = useI18n();
  const [route, setRoute] = useState<GalleryRouteFilter>("all");
  const [query, setQuery] = useState("");

  // Derived directly on render so a locale switch refreshes the translated labels.
  const routeOptions = [
    { value: "all" as const, label: t("createStudio.route.all") },
    ...ENDINGS_CONFIG.map((cfg) => ({
      value: cfg.id,
      label: t(`createArchive.endings.${cfg.labelKey}`),
    })),
  ];

  const visibleLevels = filterGalleryLevels({
    route,
    query,
    labelOf: (key) => t(`LevelName_Display.${key}`, key),
  });
  const visibleKey = visibleLevels.join("\u0000");

  useEffect(() => {
    onVisibleLevelsChange?.(visibleKey ? visibleKey.split("\u0000") : []);
  }, [onVisibleLevelsChange, visibleKey]);

  const batchIndex = useMemo(() => {
    const map = new Map<string, number>();
    batchSelected.forEach((key, index) => map.set(key, index + 1));
    return map;
  }, [batchSelected]);

  return (
    <section aria-label={t("createArchive.selectLevelTitle")} className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SpringSegmentedControl<GalleryRouteFilter>
          label={t("quickCreate.endingSelector.label")}
          options={routeOptions}
          value={route}
          onChange={setRoute}
          className="w-full min-w-0 flex-1 sm:max-w-md"
        />

        {/* Expanding search capsule — fixed surface radius, chrome curve, interruptible */}
        <div
          className={cn(
            "flex h-10 w-44 items-center gap-2 rounded-surface bg-fg/[0.05] pr-1 pl-3",
            "focus-within:w-60 focus-within:bg-elevated focus-within:ring-2 focus-within:ring-primary/20 focus-within:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.18)]",
            "transition-[width,background-color,box-shadow] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
          )}
        >
          <Icon icon={Search} className="h-4 w-4 text-fg-tertiary" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.stopPropagation();
                setQuery("");
              }
            }}
            placeholder={t("createStudio.searchLevel")}
            aria-label={t("createStudio.searchLevel")}
            className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-tertiary"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t("inventory.clearSearch")}
              title={t("inventory.clearSearch")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-tertiary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
            >
              <Icon icon={X} className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {visibleLevels.length === 0 ? (
        <div className="mt-4 flex min-h-48 flex-1 flex-col items-center justify-center gap-2 rounded-surface bg-surface text-fg-tertiary">
          <Icon icon={MapIcon} className="h-6 w-6" />
          <p className="text-sm">{t("createStudio.emptyLevels")}</p>
        </div>
      ) : (
        // Scrollport bleeds past the column into the page gutter/grid gap while keeping
        // matching padding, so card hover lift, tilt and shadow never clip at its edge.
        <div className="search-scrollbar -mr-5 -mb-6 -ml-6 min-h-0 flex-1 overflow-x-hidden overflow-y-auto pt-5 pr-6 pb-8 pl-6">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(192px,1fr))] content-start gap-4">
            {visibleLevels.map((levelKey) => {
              const label = t(`LevelName_Display.${levelKey}`, levelKey);
              const selected = multi ? batchSelected.includes(levelKey) : singleSelected === levelKey;
              return (
                <LevelGalleryCard
                  key={levelKey}
                  levelKey={levelKey}
                  label={label}
                  selected={selected}
                  multi={multi}
                  orderNumber={multi ? (batchIndex.get(levelKey) ?? 0) : 0}
                  onToggle={onToggle}
                />
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
