import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { Check, FileArchive, RotateCcw, Trash2, Users } from "lucide-react";
import type { TrashedArchive } from "@/domain/archive/models";
import { useI18n } from "@/i18n/loader";
import { useCardSpringMotion } from "@/hooks/useCardSpringMotion";
import { splitHighlightSegments } from "@/utils/archive/search";
import { formatFileSize } from "@/utils/ui/format";
import { compactTrashDate, normalizeTrashDifficulty } from "@/utils/archive/trash";
import { cn } from "@/utils/ui/format";
import Icon from "@/components/ui/Icon";

const DIFFICULTY_STYLE: Record<string, { glow: string; dot: string }> = {
  easy: { glow: "rgba(16, 185, 129, 0.30)", dot: "bg-emerald-500" },
  normal: { glow: "rgba(14, 165, 233, 0.30)", dot: "bg-sky-500" },
  hard: { glow: "rgba(245, 158, 11, 0.32)", dot: "bg-amber-500" },
  nightmare: { glow: "rgba(244, 63, 94, 0.32)", dot: "bg-rose-500" },
};
const FALLBACK_STYLE = { glow: "rgba(148, 163, 184, 0.24)", dot: "bg-slate-400" };

const MENU_WIDTH = 192;
const MENU_HEIGHT = 104;

interface TrashCardProps {
  item: TrashedArchive;
  compact?: boolean;
  selected?: boolean;
  spotlighted?: boolean;
  multiSelect?: boolean;
  disabled?: boolean;
  searchQuery?: string;
  onToggleSelect: (path: string) => void;
  onRestore: (item: TrashedArchive) => void;
  onDelete: (item: TrashedArchive) => void;
}

function Highlighted({ text, query }: { text: string; query: string }) {
  const trimmed = query.trim();
  if (!trimmed) return <>{text}</>;
  return (
    <>
      {splitHighlightSegments(text, trimmed).map((segment, index) =>
        segment.matched ? (
          <mark key={index} className="rounded-mark bg-white/22 text-white">
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}

function TrashCardImpl({
  item,
  compact = false,
  selected = false,
  spotlighted = false,
  multiSelect = false,
  disabled = false,
  searchQuery = "",
  onToggleSelect,
  onRestore,
  onDelete,
}: TrashCardProps) {
  const { t, locale } = useI18n();
  const { rootRef, tiltRef, imageRef, sheenRef, handlers } = useCardSpringMotion<HTMLDivElement>();
  const [menuState, setMenuState] = useState<{ x: number; y: number; originX: number; originY: number } | null>(null);
  const [menuIndex, setMenuIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuItemsRef = useRef<Array<HTMLButtonElement | null>>([null, null]);

  const difficultyKey = normalizeTrashDifficulty(item.difficulty);
  const tone = DIFFICULTY_STYLE[difficultyKey] ?? FALLBACK_STYLE;
  const difficultyLabel = difficultyKey ? t(`createArchive.difficultyLevels.${difficultyKey}`, item.difficulty) : "";
  const shortDate = compactTrashDate(item.date, locale, t("archiveCard.today"), t("archiveCard.yesterday"));
  const modeLabel = item.mode.toLowerCase() === "multiplayer" ? t("trash.card.multiplayer") : item.mode;

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu || !menuState) return;
    menu.style.transformOrigin = `${menuState.originX}px ${menuState.originY}px`;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && typeof menu.animate === "function") {
      menu.animate(
        [
          { opacity: 0, transform: "scale(0.9)" },
          { opacity: 1, transform: "scale(1)" },
        ],
        { duration: 240, easing: "cubic-bezier(0.32, 0.72, 0, 1)" },
      );
    }
    menuItemsRef.current[0]?.focus({ preventScroll: true });
  }, [menuState]);

  useEffect(() => {
    if (!menuState) return;
    const close = () => setMenuState(null);
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
        menuItemsRef.current[0]?.blur();
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menuState]);

  const openMenuAt = useCallback((clientX: number, clientY: number) => {
    const x = Math.max(8, Math.min(clientX, window.innerWidth - MENU_WIDTH - 8));
    const y = Math.max(8, Math.min(clientY, window.innerHeight - MENU_HEIGHT - 8));
    setMenuIndex(0);
    setMenuState({
      x,
      y,
      originX: Math.max(0, Math.min(MENU_WIDTH, clientX - x)),
      originY: Math.max(0, Math.min(MENU_HEIGHT, clientY - y)),
    });
  }, []);

  const runRestore = (event?: ReactMouseEvent<HTMLButtonElement>) => {
    event?.stopPropagation();
    if (disabled) return;
    if (event && event.detail > 0) event.currentTarget.blur();
    setMenuState(null);
    onRestore(item);
  };

  const runDelete = (event?: ReactMouseEvent<HTMLButtonElement>) => {
    event?.stopPropagation();
    if (disabled) return;
    if (event && event.detail > 0) event.currentTarget.blur();
    setMenuState(null);
    onDelete(item);
  };

  const actionItems = [
    { label: t("trash.card.restore"), icon: RotateCcw, danger: false, run: runRestore },
    { label: t("trash.card.delete"), icon: Trash2, danger: true, run: runDelete },
  ];

  return (
    <>
      <article
        ref={rootRef}
        role={multiSelect ? "checkbox" : undefined}
        aria-checked={multiSelect ? selected : undefined}
        aria-label={multiSelect ? item.name : undefined}
        tabIndex={multiSelect ? 0 : undefined}
        title={`${item.name}\n${formatFileSize(item.fileSize)}${item.date ? ` · ${item.date}` : ""}`}
        style={{ perspective: "1050px", contain: "layout" }}
        onClick={() => {
          if (multiSelect && !disabled) onToggleSelect(item.originalPath);
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!multiSelect && !disabled) openMenuAt(event.clientX, event.clientY);
        }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (multiSelect && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            onToggleSelect(item.originalPath);
          } else if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
            if (multiSelect || disabled) return;
            event.preventDefault();
            const rect = event.currentTarget.getBoundingClientRect();
            openMenuAt(rect.left + rect.width * 0.7, rect.top + 48);
          }
        }}
        {...handlers}
        className={cn(
          "group relative h-full w-full rounded-surface outline-none select-none",
          multiSelect && "cursor-pointer",
          multiSelect && selected && "drop-shadow-[0_16px_24px_rgba(0,0,0,0.16)]",
        )}
      >
        <div
          ref={tiltRef}
          className={cn(
            "flex h-full w-full flex-col overflow-hidden rounded-surface bg-card text-fg shadow-media transition-[box-shadow] duration-300 ease-out",
            (multiSelect && selected) || spotlighted
              ? "ring-2 ring-primary"
              : "ring-1 ring-fg/[0.06] group-hover:shadow-media-hover",
            disabled && "opacity-70",
          )}
        >
          <div className="relative min-h-0 flex-1 overflow-hidden bg-[#16181d] text-white">
            <div
              ref={imageRef}
              aria-hidden="true"
              className="absolute inset-0"
              style={{
                transform: "scale(1.04)",
                background: `radial-gradient(circle at 50% 44%, ${tone.glow}, transparent 70%), linear-gradient(160deg, #20242c 0%, #14161b 72%)`,
              }}
            >
              <div
                className="absolute inset-0 opacity-35"
                style={{
                  backgroundImage:
                    "linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)",
                  backgroundSize: "20px 20px",
                }}
              />
              <svg
                viewBox="0 0 320 200"
                preserveAspectRatio="xMidYMid slice"
                className="absolute inset-0 h-full w-full"
              >
                <g fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="1">
                  <circle cx="160" cy="86" r="30" />
                  <circle cx="160" cy="86" r="52" />
                  <circle cx="160" cy="86" r="78" />
                  <circle cx="160" cy="86" r="106" />
                  <line x1="160" y1="0" x2="160" y2="200" strokeDasharray="4 8" />
                  <line x1="0" y1="86" x2="320" y2="86" strokeDasharray="4 8" />
                </g>
              </svg>
            </div>

            {/* Recovery emblem: a single centered token over the contour field. */}
            <div className="pointer-events-none absolute inset-x-0 top-8 bottom-12 flex items-center justify-center">
              <div className="relative flex h-14 w-14 items-center justify-center rounded-control bg-white/[0.09] text-white/88 shadow-[0_16px_32px_-12px_rgba(0,0,0,0.52)] ring-1 ring-white/15 backdrop-blur-md">
                <Icon icon={FileArchive} className="h-6 w-6" strokeWidth={1.65} />
              </div>
            </div>

            <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.88)_0%,rgba(0,0,0,0.52)_28%,transparent_62%)]" />
            <div
              ref={sheenRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-0 mix-blend-soft-light"
              style={{
                background:
                  "radial-gradient(240px circle at var(--mx, 50%) var(--my, 50%), rgba(255,255,255,0.55), transparent 66%)",
              }}
            />

            {difficultyLabel && (
              <span className="pointer-events-none absolute top-3 left-3 flex h-6 items-center gap-1 rounded-control bg-black/42 px-2 text-[11px] leading-none font-medium text-white/90 ring-1 ring-white/15 backdrop-blur-xl">
                <span className={cn("h-2 w-2 rounded-pill", tone.dot)} />
                {difficultyLabel}
              </span>
            )}

            {multiSelect ? (
              <span
                className={cn(
                  "absolute top-3 right-3 flex h-6 w-6 items-center justify-center rounded-pill transition-[background-color,box-shadow] duration-200",
                  selected
                    ? "bg-primary text-white shadow-[0_4px_12px_rgba(0,0,0,0.3)] ring-2 ring-white/90"
                    : "bg-black/25 text-transparent ring-2 ring-white/85 backdrop-blur-md",
                )}
              >
                {selected && <Icon icon={Check} className="h-3.5 w-3.5" strokeWidth={2.4} />}
              </span>
            ) : (
              item.mode && (
                <span
                  title={modeLabel}
                  className="pointer-events-none absolute top-3 right-3 flex h-6 w-6 items-center justify-center rounded-control bg-black/42 text-white/80 ring-1 ring-white/15 backdrop-blur-xl"
                >
                  <Icon icon={Users} className="h-3 w-3" />
                </span>
              )
            )}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 px-4 pb-3">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="min-w-0 flex-1 truncate text-[14px] leading-5 font-semibold tracking-[-0.01em] text-white">
                  <Highlighted text={item.name} query={searchQuery} />
                </h3>
                {shortDate && (
                  <span className="shrink-0 text-[11px] leading-4 tabular-nums text-white/68">{shortDate}</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex h-14 shrink-0 items-center justify-between gap-2 bg-card px-3">
            <span className="min-w-0 truncate text-[11px] tabular-nums text-fg-tertiary">
              {formatFileSize(item.fileSize)}
            </span>
            {multiSelect ? (
              <span className="shrink-0 text-[11px] text-fg-tertiary">{modeLabel}</span>
            ) : (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={runRestore}
                  aria-label={t("trash.card.restore")}
                  title={t("trash.card.restore")}
                  className="flex h-8 items-center justify-center gap-1 rounded-control bg-primary/12 px-2 text-[12px] font-medium text-primary transition-[background-color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary/20 active:scale-[0.98] disabled:opacity-40"
                >
                  <Icon icon={RotateCcw} className="h-3.5 w-3.5" />
                  {!compact && <span>{t("trash.card.restore")}</span>}
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={runDelete}
                  aria-label={t("trash.card.delete")}
                  title={t("trash.card.delete")}
                  className="flex h-8 w-8 items-center justify-center rounded-control text-fg-tertiary transition-[background-color,color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-danger-soft hover:text-danger active:scale-95 disabled:opacity-40"
                >
                  <Icon icon={Trash2} className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </article>

      {menuState &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={item.name}
            style={{ left: menuState.x, top: menuState.y, width: MENU_WIDTH }}
            onClick={(event) => event.stopPropagation()}
            onContextMenu={(event) => event.preventDefault()}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const next = (menuIndex + (event.key === "ArrowDown" ? 1 : -1) + 2) % 2;
                setMenuIndex(next);
                menuItemsRef.current[next]?.focus({ preventScroll: true });
              }
            }}
            className="fixed z-[500] rounded-surface bg-glass/95 p-2 text-[12.5px] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.34),0_4px_16px_-4px_rgba(0,0,0,0.12)] ring-1 ring-fg/10 backdrop-blur-2xl"
          >
            {actionItems.map((action, index) => (
              <button
                key={action.label}
                ref={(node) => {
                  menuItemsRef.current[index] = node;
                }}
                type="button"
                role="menuitem"
                onMouseEnter={() => setMenuIndex(index)}
                onClick={action.run}
                className={cn(
                  "flex h-9 w-full items-center gap-2 rounded-control px-2 text-left transition-colors duration-100",
                  action.danger
                    ? "text-danger hover:bg-danger-soft"
                    : menuIndex === index
                      ? "bg-primary/10 text-fg"
                      : "text-fg hover:bg-fg/[0.06]",
                )}
              >
                <Icon
                  icon={action.icon}
                  className={cn("h-4 w-4", action.danger ? "text-danger" : "text-fg-secondary")}
                />
                {action.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

export const TrashCard = memo(TrashCardImpl);
export default TrashCard;
