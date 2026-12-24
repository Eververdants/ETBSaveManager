import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/i18n/loader";
import { useArchiveStore } from "@/stores/archiveStore";
import Icon from "@/components/ui/Icon";
import { getLevelName } from "@/utils/levelUtils";

const HISTORY_KEY = "archive-search-history";
const MAX_HISTORY = 5;

function getHistory(): string[] {
  try {
    const raw = sessionStorage.getItem(HISTORY_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function pushHistory(query: string): void {
  if (!query.trim()) return;
  try {
    const next = [query.trim(), ...getHistory().filter((h) => h !== query.trim())].slice(0, MAX_HISTORY);
    sessionStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export interface ArchiveSearchFilterProps {
  open: boolean;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  archiveDifficulty: string;
  onArchiveDifficultyChange: (value: string) => void;
  visibility: string;
  onVisibilityChange: (value: string) => void;
  hasActiveFilters: boolean;
  resultCount: number;
  totalCount: number;
  onClearFilters: () => void;
  onClose: () => void;
}

export default function ArchiveSearchFilter({
  open,
  searchQuery,
  onSearchQueryChange,
  archiveDifficulty,
  onArchiveDifficultyChange,
  visibility,
  onVisibilityChange,
  hasActiveFilters,
  resultCount,
  totalCount,
  onClearFilters,
  onClose,
}: ArchiveSearchFilterProps) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const archives = useArchiveStore((s) => s.archives);
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setHistory(getHistory());
    const timer = setTimeout(() => inputRef.current?.focus(), 40);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  const suggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return archives
      .filter(
        (a) =>
          (a.displayName ?? "").toLowerCase().includes(q) ||
          a.name.toLowerCase().includes(q) ||
          a.currentLevel.toLowerCase().includes(q),
      )
      .slice(0, 3);
  }, [archives, searchQuery]);

  if (!open) return null;

  const selectValue = (value: string) => {
    pushHistory(value);
    onSearchQueryChange(value);
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-start justify-center bg-overlay p-6 pt-[10vh] backdrop-blur-xl animate-[fadeIn_0.18s_ease-out]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-sheet border border-line bg-glass text-fg shadow-glass backdrop-blur-2xl animate-[searchPanelIn_0.34s_cubic-bezier(0.22,1.32,0.36,1)]">
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <Icon icon={["fas", "search"]} className="text-fg-tertiary" />
          <input
            ref={inputRef}
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            onBlur={() => pushHistory(searchQuery)}
            placeholder={t("archiveSearch.searchPlaceholder")}
            className="flex-1 bg-transparent text-base text-fg outline-none placeholder:text-fg-tertiary"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchQueryChange("")}
              className="flex h-6 w-6 items-center justify-center rounded-pill text-fg-tertiary hover:bg-surface-hover"
              aria-label={t("common.close")}
            >
              <Icon icon={["fas", "times"]} className="h-3 w-3" />
            </button>
          )}
          <kbd className="rounded-pill bg-surface-2 px-2 py-0.5 text-[10px] text-fg-tertiary">ESC</kbd>
        </div>

        {suggestions.length > 0 && (
          <div className="border-b border-line px-4 py-2">
            <div className="mb-1 px-1 text-[10px] font-medium tracking-wide text-fg-tertiary uppercase">
              {t("archiveSearch.suggestions")}
            </div>
            {suggestions.map((a) => (
              <button
                key={a.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSearchQueryChange(a.name);
                }}
                className="flex w-full items-center justify-between gap-3 rounded-tile px-2 py-2 text-left text-sm hover:bg-surface-hover"
              >
                <span className="truncate">{a.displayName || a.name}</span>
                <span className="shrink-0 text-xs text-fg-tertiary">{getLevelName(a.currentLevel)}</span>
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 px-5 py-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-fg-tertiary">{t("archiveSearch.archiveDifficulty")}</span>
            <select
              value={archiveDifficulty}
              onChange={(e) => onArchiveDifficultyChange(e.target.value)}
              className="rounded-pill border border-line bg-surface px-3 py-2 text-sm text-fg outline-none"
            >
              <option value="">{t("archiveSearch.allDifficulties")}</option>
              <option value="easy">{t("createArchive.difficultyLevels.easy")}</option>
              <option value="normal">{t("createArchive.difficultyLevels.normal")}</option>
              <option value="hard">{t("createArchive.difficultyLevels.hard")}</option>
              <option value="nightmare">{t("createArchive.difficultyLevels.nightmare")}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-fg-tertiary">{t("archiveSearch.visibility")}</span>
            <select
              value={visibility}
              onChange={(e) => onVisibilityChange(e.target.value)}
              className="rounded-pill border border-line bg-surface px-3 py-2 text-sm text-fg outline-none"
            >
              <option value="">{t("archiveSearch.allVisibilities")}</option>
              <option value="visible">{t("archiveSearch.visible")}</option>
              <option value="hidden">{t("archiveSearch.hidden")}</option>
            </select>
          </label>
        </div>

        {history.length > 0 && !searchQuery && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
            <span className="text-[11px] text-fg-tertiary">{t("archiveSearch.searchHistory")}:</span>
            {history.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => selectValue(h)}
                className="rounded-pill bg-surface-2 px-3 py-1 text-xs text-fg-secondary transition hover:bg-surface-hover hover:text-fg"
              >
                {h}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                sessionStorage.removeItem(HISTORY_KEY);
                setHistory([]);
              }}
              className="ml-auto text-[11px] text-fg-tertiary hover:text-fg"
            >
              {t("archiveSearch.clearHistory")}
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-line bg-surface/50 px-5 py-3">
          <span className="text-xs text-fg-secondary">
            {t("archiveSearch.found", { count: resultCount, total: totalCount })}
          </span>
          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className="inline-flex items-center gap-1.5 rounded-pill border border-line px-3 py-1.5 text-xs text-fg-secondary transition hover:bg-surface-hover hover:text-fg"
              >
                <Icon icon={["fas", "xmark"]} className="h-3 w-3" />
                {t("archiveSearch.clearFilters")}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                pushHistory(searchQuery);
                onClose();
              }}
              className="rounded-pill bg-primary px-4 py-1.5 text-xs font-medium text-white transition hover:bg-primary-hover"
            >
              {t("common.confirm")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
