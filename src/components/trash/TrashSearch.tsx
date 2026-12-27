import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Check, ListFilter, Search, X } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { CHROME_EASING } from "@/components/layout/chromeLayout";
import { createTween, easeChrome, retargetTween, sampleTweensFrame } from "@/utils/motion";
import { normalizeTrashDifficulty } from "@/utils/trashArchive";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

const CLOSED_WIDTH = 32;
const OPEN_WIDTH = 248;
const LAYER_WIDTH = OPEN_WIDTH - CLOSED_WIDTH;
const MORPH_OPEN_MS = 280;
const MORPH_CLOSE_MS = 200;

const DIFFICULTIES = [
  { value: "", labelKey: "archiveSearch.all", dot: "bg-fg-tertiary" },
  { value: "easy", labelKey: "createArchive.difficultyLevels.easy", dot: "bg-emerald-500" },
  { value: "normal", labelKey: "createArchive.difficultyLevels.normal", dot: "bg-sky-500" },
  { value: "hard", labelKey: "createArchive.difficultyLevels.hard", dot: "bg-amber-500" },
  { value: "nightmare", labelKey: "createArchive.difficultyLevels.nightmare", dot: "bg-rose-500" },
] as const;

interface TrashSearchProps {
  query: string;
  onQueryChange: (value: string) => void;
  difficulty: string;
  onDifficultyChange: (value: string) => void;
}

/** Inline search morph: width and cross-fade always retarget from the live frame. */
export default function TrashSearch({ query, onQueryChange, difficulty, onDifficultyChange }: TrashSearchProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const openRef = useRef(false);
  const controllerRef = useRef<{ setOpen: (next: boolean) => void } | null>(null);

  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    const layer = layerRef.current;
    if (!surface || !layer) return;
    const progress = createTween(openRef.current ? 1 : 0, easeChrome);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId: number | null = null;
    let lastWidth = -1;
    let lastOpacity = -1;

    const apply = () => {
      const p = progress.value;
      const width = CLOSED_WIDTH + (OPEN_WIDTH - CLOSED_WIDTH) * p;
      const opacity = Math.max(0, Math.min(1, (p - 0.12) / 0.88));
      if (Math.abs(width - lastWidth) > 0.01) {
        surface.style.width = `${width.toFixed(2)}px`;
        lastWidth = width;
      }
      if (Math.abs(opacity - lastOpacity) > 0.002 || progress.duration === 0) {
        layer.style.opacity = opacity.toFixed(3);
        layer.style.transform = `translate3d(${(-6 * (1 - p)).toFixed(2)}px, 0, 0)`;
        lastOpacity = opacity;
      }
      layer.style.pointerEvents = openRef.current && p > 0.5 ? "auto" : "none";
    };

    const tick = (now: number) => {
      const done = sampleTweensFrame([progress], now);
      apply();
      if (done) {
        rafId = null;
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const kick = () => {
      if (reducedMotion) {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        rafId = null;
        progress.value = progress.to;
        progress.duration = 0;
        apply();
        return;
      }
      if (rafId === null) rafId = window.requestAnimationFrame(tick);
    };

    apply();
    controllerRef.current = {
      setOpen: (next) => {
        const target = next ? 1 : 0;
        const distance = Math.abs(target - progress.value);
        const duration = Math.max(90, (next ? MORPH_OPEN_MS : MORPH_CLOSE_MS) * distance);
        retargetTween(progress, target, performance.now(), duration);
        kick();
      },
    };

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      controllerRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    openRef.current = open;
    controllerRef.current?.setOpen(open);
    if (open) {
      const frame = window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
      return () => window.cancelAnimationFrame(frame);
    }
  }, [open]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current && !rootRef.current.contains(target) && openRef.current && !query.trim()) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [query]);

  useEffect(() => {
    if (!filterOpen) return;
    const popover = popoverRef.current;
    if (
      popover &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      typeof popover.animate === "function"
    ) {
      popover.style.transformOrigin = "top right";
      popover.animate(
        [
          { opacity: 0, transform: "scale(0.96) translate3d(0, -4px, 0)" },
          { opacity: 1, transform: "scale(1) translate3d(0, 0, 0)" },
        ],
        { duration: 200, easing: CHROME_EASING },
      );
    }
    const selectedIndex = Math.max(
      0,
      DIFFICULTIES.findIndex((item) => item.value === normalizeTrashDifficulty(difficulty)),
    );
    optionRefs.current[selectedIndex]?.focus({ preventScroll: true });

    const onPointerDown = (event: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.parentElement?.contains(event.target as Node)) {
        setFilterOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setFilterOpen(false);
      filterButtonRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [difficulty, filterOpen]);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (document.querySelector('[role="alertdialog"]')) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  const handleInputKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement>) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (query) {
        onQueryChange("");
      } else {
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    },
    [onQueryChange, query],
  );

  return (
    <div ref={rootRef} className="relative flex items-center gap-2">
      <div
        ref={surfaceRef}
        style={{ width: CLOSED_WIDTH }}
        className="relative h-8 shrink-0 overflow-hidden rounded-control bg-elevated ring-1 ring-fg/10 transition-shadow duration-150 focus-within:ring-2 focus-within:ring-primary/30"
      >
        <button
          ref={triggerRef}
          type="button"
          tabIndex={open ? -1 : 0}
          aria-label={t("common.search")}
          aria-expanded={open}
          title={`${t("common.search")} (/)`}
          onClick={() => setOpen(true)}
          className="flex h-8 w-8 items-center justify-center rounded-control text-fg-secondary transition-colors duration-150 hover:text-fg focus-visible:outline-none"
        >
          <Icon icon={Search} className="h-4 w-4" />
        </button>

        <div
          ref={layerRef}
          aria-hidden={!open}
          inert={!open}
          style={{ width: LAYER_WIDTH, opacity: 0 }}
          className="absolute top-0 left-8 flex h-8 items-center"
        >
          <input
            ref={inputRef}
            type="text"
            value={query}
            tabIndex={open ? 0 : -1}
            placeholder={t("trash.searchPlaceholder")}
            aria-label={t("trash.searchPlaceholder")}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={handleInputKeyDown}
            className="h-8 w-full rounded-control bg-transparent pr-8 pl-1 text-[12px] text-fg outline-none placeholder:text-fg-tertiary focus-visible:outline-none"
          />
          {query && (
            <button
              type="button"
              tabIndex={open ? 0 : -1}
              aria-label={t("common.close")}
              onClick={() => {
                onQueryChange("");
                inputRef.current?.focus({ preventScroll: true });
              }}
              className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-control text-fg-tertiary transition-colors duration-150 hover:bg-fg/[0.08] hover:text-fg"
            >
              <Icon icon={X} className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      <div className="relative">
        <button
          ref={filterButtonRef}
          type="button"
          aria-label={t("archiveSearch.difficulty")}
          aria-expanded={filterOpen}
          aria-haspopup="menu"
          title={t("archiveSearch.difficulty")}
          onClick={() => setFilterOpen((value) => !value)}
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-control transition-[background-color,color] duration-150",
            filterOpen || difficulty
              ? "bg-primary/12 text-primary"
              : "bg-elevated text-fg-secondary ring-1 ring-fg/10 hover:bg-fg/[0.06] hover:text-fg",
          )}
        >
          <Icon icon={ListFilter} className="h-4 w-4" />
        </button>

        {filterOpen && (
          <div
            ref={popoverRef}
            role="menu"
            aria-label={t("archiveSearch.difficulty")}
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              event.preventDefault();
              const current = optionRefs.current.findIndex((el) => el === document.activeElement);
              const next =
                (Math.max(0, current) + (event.key === "ArrowDown" ? 1 : -1) + DIFFICULTIES.length) %
                DIFFICULTIES.length;
              optionRefs.current[next]?.focus({ preventScroll: true });
            }}
            className="absolute top-10 right-0 z-[140] flex w-48 flex-col gap-1 rounded-surface bg-elevated p-2 shadow-[0_20px_48px_-12px_rgba(0,0,0,0.28),0_4px_12px_rgba(0,0,0,0.08)] ring-1 ring-fg/10"
          >
            <div className="flex h-6 items-center px-2 text-[11px] font-medium text-fg-tertiary">
              {t("archiveSearch.difficulty")}
            </div>
            {DIFFICULTIES.map((option, index) => {
              const active = normalizeTrashDifficulty(difficulty) === option.value;
              return (
                <button
                  key={option.value || "all"}
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    onDifficultyChange(option.value);
                    setFilterOpen(false);
                    filterButtonRef.current?.focus({ preventScroll: true });
                  }}
                  className={cn(
                    "flex h-8 w-full items-center gap-2 rounded-control px-2 text-[12px] font-medium transition-colors duration-150",
                    active ? "bg-primary/10 text-fg" : "text-fg-secondary hover:bg-fg/[0.06] hover:text-fg",
                  )}
                >
                  <span className={cn("h-2 w-2 rounded-pill", option.dot)} />
                  <span className="flex-1 text-left">{t(option.labelKey)}</span>
                  {active && <Icon icon={Check} className="h-4 w-4 text-primary" strokeWidth={2} />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
