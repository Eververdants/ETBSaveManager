import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useArchiveStore } from "@/stores/archiveStore";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";
import { getLevelImage } from "@/utils/levelUtils";

export default function GlobalSearchPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const archives = useArchiveStore((s) => s.archives);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(timer);
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return archives.slice(0, 8);
    return archives
      .filter((a) => {
        return (
          a.name.toLowerCase().includes(q) ||
          (a.displayName ?? "").toLowerCase().includes(q) ||
          a.currentLevel.toLowerCase().includes(q) ||
          a.archiveDifficulty.toLowerCase().includes(q)
        );
      })
      .slice(0, 20);
  }, [archives, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, Math.max(0, results.length - 1)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "Enter") {
        const target = results[activeIndex];
        if (target) {
          navigate(`/edit-archive/${target.id}`);
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, results, activeIndex, navigate, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[250] flex items-start justify-center bg-overlay p-6 pt-[12vh] backdrop-blur-xl animate-[fadeIn_0.15s_ease]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-sheet border border-line bg-glass shadow-glass backdrop-blur-2xl animate-[popIn_0.18s_ease]">
        <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <Icon icon={["fas", "search"]} className="text-fg-tertiary" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("archiveSearch.searchPanel.placeholder", "Search archives...")}
            className="flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-tertiary"
          />
          <kbd className="rounded-pill bg-surface-2 px-2 py-0.5 text-[10px] text-fg-tertiary">ESC</kbd>
        </div>
        <div className="max-h-[52vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-sm text-fg-tertiary">
              <Icon icon={["fas", "search"]} className="text-xl" />
              {query ? t("archiveSearch.noResults") : t("archiveSearch.searchPanel.hint")}
            </div>
          ) : (
            results.map((archive, index) => (
              <button
                key={`${archive.id}-${archive.path}`}
                type="button"
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => {
                  navigate(`/edit-archive/${archive.id}`);
                  onClose();
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-tile px-3 py-2.5 text-left transition",
                  index === activeIndex ? "bg-surface-hover" : "hover:bg-surface-hover/60",
                )}
              >
                <img
                  src={getLevelImage(archive.currentLevel)}
                  alt=""
                  className="h-10 w-16 shrink-0 rounded-tag object-cover"
                  loading="lazy"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-fg">{archive.displayName || archive.name}</div>
                  <div className="truncate text-xs text-fg-tertiary">
                    {archive.currentLevel} · {t(`archiveCard.${archive.archiveDifficulty}`, archive.archiveDifficulty)}
                  </div>
                </div>
                <Icon icon={["fas", "arrow-right"]} className="text-xs text-fg-tertiary" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
