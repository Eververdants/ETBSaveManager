import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ArchiveData } from "@/types";
import { useI18n } from "@/i18n/loader";
import { getLevelImage } from "@/utils/levelUtils";
import { splitHighlightSegments, tokenizeSearchQuery } from "@/utils/archiveSearch";
import { useCardSpringMotion } from "@/hooks/useCardSpringMotion";
import { cn, formatDate } from "@/lib/utils";

export interface ArchiveCardProps {
  archive: ArchiveData;
  selected?: boolean;
  multiSelectMode?: boolean;
  searchQuery?: string;
  onToggleVisibility: (archive: ArchiveData) => void;
  onEdit: (archive: ArchiveData) => void;
  onDelete: (archive: ArchiveData) => void;
  onToggleSelect: (id: number) => void;
}

const DIFFICULTY_DOT: Record<string, string> = {
  easy: "bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.16)]",
  normal: "bg-sky-500 shadow-[0_0_0_3px_rgba(14,165,233,0.16)]",
  hard: "bg-amber-500 shadow-[0_0_0_3px_rgba(245,158,11,0.18)]",
  nightmare: "bg-rose-500 shadow-[0_0_0_3px_rgba(244,63,94,0.18)]",
};

type GlyphKind = "eye" | "eye-off" | "edit" | "trash" | "check";

function Glyph({ kind, className }: { kind: GlyphKind; className?: string }) {
  let paths: ReactNode;
  if (kind === "eye") {
    paths = (
      <>
        <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    );
  } else if (kind === "eye-off") {
    paths = (
      <>
        <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
        <path d="M10.7 5.1A10.5 10.5 0 0 1 12 5c7 0 10 7 10 7a13 13 0 0 1-1.7 2.7M6.6 6.6A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
        <path d="M2 2l20 20" />
      </>
    );
  } else if (kind === "edit") {
    paths = (
      <>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </>
    );
  } else if (kind === "trash") {
    paths = (
      <>
        <path d="M4 7h16" />
        <path d="M6 7l.8 12a2 2 0 0 0 2 1.8h6.4a2 2 0 0 0 2-1.8L18 7" />
        <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
        <path d="M10 11.5v5M14 11.5v5" />
      </>
    );
  } else {
    paths = <path d="m5 12.5 4.5 4.5L19 7.5" />;
  }
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {paths}
    </svg>
  );
}

function Highlighted({ text, query, onDark = false }: { text: string; query: string; onDark?: boolean }) {
  const trimmed = query.trim();
  if (!trimmed) return <>{text}</>;
  return (
    <>
      {splitHighlightSegments(text, trimmed).map((segment, index) =>
        segment.matched ? (
          <span
            key={index}
            className={cn("rounded-[4px] px-0.5", onDark ? "bg-white text-black" : "bg-primary/15 text-fg")}
          >
            {segment.text}
          </span>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}

function compactDate(value: string, locale: string, todayLabel: string, yesterdayLabel: string): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(d)) / 86_400_000);
  if (days === 0) return todayLabel;
  if (days === 1) return yesterdayLabel;
  const sameYear = now.getFullYear() === d.getFullYear();
  return d.toLocaleDateString(
    locale,
    sameYear ? { month: "short", day: "numeric" } : { year: "numeric", month: "numeric", day: "numeric" },
  );
}

const MENU_WIDTH = 204;
const MENU_HEIGHT = 152;

function ArchiveCardImpl({
  archive,
  selected = false,
  multiSelectMode = false,
  searchQuery = "",
  onToggleVisibility,
  onEdit,
  onDelete,
  onToggleSelect,
}: ArchiveCardProps) {
  const { t, locale } = useI18n();
  const levelName = t(`LevelName_Display.${archive.currentLevel}`, archive.currentLevel);
  const diffLabel = t(`createArchive.difficultyLevels.${archive.archiveDifficulty}`, archive.archiveDifficulty);
  const title = archive.displayName || archive.name;
  const hasFileName = Boolean(archive.displayName && archive.displayName !== archive.name);
  const fullTitle = hasFileName ? `${archive.displayName} · ${archive.name}` : archive.name;
  const hoverTitle = `${fullTitle}\n${t("archiveCard.currentLevel")}: ${levelName}\n${formatDate(archive.date)}`;

  const shortDate = compactDate(archive.date, locale, t("archiveCard.today"), t("archiveCard.yesterday"));

  const tokens = tokenizeSearchQuery(searchQuery);
  const showFileName =
    hasFileName &&
    tokens.length > 0 &&
    splitHighlightSegments(archive.name, searchQuery).some((s) => s.matched) &&
    !splitHighlightSegments(title, searchQuery).some((s) => s.matched);

  const { rootRef, tiltRef, imageRef, sheenRef, handlers } = useCardSpringMotion();
  const [menuState, setMenuState] = useState<{ x: number; y: number; originX: number; originY: number } | null>(null);
  const [menuIndex, setMenuIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([null, null, null]);

  // Staggered spring entrance on mount only (keys are stable, so refreshes never replay).
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const siblings = el.parentElement ? Array.from(el.parentElement.children) : [];
    const index = Math.max(0, siblings.indexOf(el));
    const anim = el.animate(
      [
        { opacity: 0, transform: "translate3d(0, 22px, 0) scale(0.94)" },
        { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
      ],
      {
        id: "archive-enter",
        duration: 520,
        delay: Math.min(index, 12) * 26,
        easing: "cubic-bezier(0.2, 1.16, 0.32, 1)",
        fill: "backwards",
      },
    );
    return () => {
      if (anim.playState === "running") anim.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Spring pop anchored at the pointer for context menu.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu || !menuState) return;
    menu.style.transformOrigin = `${menuState.originX}px ${menuState.originY}px`;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      menu.animate(
        [
          { opacity: 0, transform: "scale(0.82)" },
          { opacity: 1, transform: "scale(1)" },
        ],
        { duration: 280, easing: "cubic-bezier(0.2, 1.28, 0.36, 1)" },
      );
    }
    itemRefs.current[0]?.focus({ preventScroll: true });
  }, [menuState]);

  useEffect(() => {
    if (!menuState) return;
    const close = () => setMenuState(null);
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
        rootRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menuState, rootRef]);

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

  const runVisibility = useCallback(
    (e: ReactMouseEvent) => {
      e.stopPropagation();
      setMenuState(null);
      onToggleVisibility({ ...archive, isVisible: !archive.isVisible });
    },
    [archive, onToggleVisibility],
  );

  const runEdit = useCallback(
    (e: ReactMouseEvent) => {
      e.stopPropagation();
      setMenuState(null);
      onEdit(archive);
    },
    [archive, onEdit],
  );

  const runDelete = useCallback(
    (e: ReactMouseEvent) => {
      e.stopPropagation();
      setMenuState(null);
      onDelete(archive);
    },
    [archive, onDelete],
  );

  const activateCard = useCallback(() => {
    if (multiSelectMode) onToggleSelect(archive.id);
    else onEdit(archive);
  }, [archive, multiSelectMode, onEdit, onToggleSelect]);

  const isPicked = multiSelectMode && selected;

  const actionButtons = [
    {
      key: "visibility",
      icon: (archive.isVisible ? "eye-off" : "eye") as GlyphKind,
      label: archive.isVisible ? t("archiveCard.hideLabel") : t("archiveCard.showLabel"),
      onClick: runVisibility,
    },
    {
      key: "edit",
      icon: "edit" as GlyphKind,
      label: t("archiveCard.editLabel"),
      onClick: runEdit,
    },
    {
      key: "delete",
      icon: "trash" as GlyphKind,
      label: t("archiveCard.deleteLabel"),
      onClick: runDelete,
    },
  ];

  return (
    <>
      <article
        ref={rootRef}
        data-archive-id={archive.id}
        tabIndex={0}
        role="button"
        aria-pressed={multiSelectMode ? selected : undefined}
        aria-label={title}
        title={hoverTitle}
        style={{ perspective: "1050px" }}
        onClick={activateCard}
        {...(multiSelectMode ? {} : handlers)}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!multiSelectMode) openMenuAt(e.clientX, e.clientY);
        }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            activateCard();
          } else if (e.key === "Delete" && !multiSelectMode) {
            e.preventDefault();
            onDelete(archive);
          } else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
            if (multiSelectMode) return;
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            openMenuAt(rect.left + rect.width * 0.7, rect.top + 48);
          }
        }}
        className="group relative cursor-pointer rounded-[16px] outline-none select-none"
      >
        <div
          ref={tiltRef}
          className={cn(
            "relative aspect-[16/10] w-full overflow-hidden rounded-[16px] bg-surface-2 text-white transition-[box-shadow] duration-300 ease-out",
            "group-focus-visible:ring-2 group-focus-visible:ring-primary",
            isPicked
              ? "ring-2 ring-primary shadow-[0_18px_40px_-14px_var(--color-primary)]"
              : multiSelectMode
                ? "ring-1 ring-fg/10 shadow-[0_2px_8px_-2px_rgba(0,0,0,0.1)] group-hover:ring-fg/25"
                : "shadow-[0_2px_6px_-1px_rgba(0,0,0,0.12),0_8px_20px_-8px_rgba(0,0,0,0.16)] ring-1 ring-fg/[0.08] group-hover:shadow-[0_22px_46px_-14px_rgba(0,0,0,0.34),0_8px_20px_-8px_rgba(0,0,0,0.2)]",
          )}
        >
          <img
            ref={imageRef}
            src={getLevelImage(archive.currentLevel)}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            style={{ transform: "scale(1.04)" }}
            className={cn(
              "absolute inset-0 h-full w-full object-cover transition-[filter] duration-500 ease-out",
              archive.isVisible ? "saturate-105 brightness-100" : "saturate-[0.2] brightness-[0.72]",
            )}
            onError={(e) => {
              e.currentTarget.style.opacity = "0";
            }}
          />

          {/* Multi-stop eased bottom scrim (pure gradient, no glass slab) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.88)_0%,rgba(0,0,0,0.64)_26%,rgba(0,0,0,0.28)_50%,transparent_74%)]"
          />
          {/* Extra hover depth scrim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          />
          {/* Subtle top scrim for corner tag legibility */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/32 to-transparent"
          />

          {/* Cursor-tracking specular light */}
          <div
            ref={sheenRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-0 mix-blend-soft-light"
            style={{
              background:
                "radial-gradient(280px circle at var(--mx, 50%) var(--my, 50%), rgba(255,255,255,0.6), transparent 65%)",
            }}
          />

          {/* Difficulty tag: architectural rounded-square frosted chip */}
          <div
            title={t(`archiveCard.${archive.archiveDifficulty}`, archive.archiveDifficulty)}
            className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-[7px] bg-black/42 px-2 py-1 text-[10.5px] leading-none font-medium text-white/92 ring-1 ring-white/15 backdrop-blur-xl"
          >
            <span
              className={cn("h-1.5 w-1.5 rounded-full", DIFFICULTY_DOT[archive.archiveDifficulty] ?? "bg-white/60")}
            />
            {diffLabel}
          </div>

          {/* Multi-select circle occupies top-right (shared with action slot) */}
          {multiSelectMode && (
            <span
              className={cn(
                "absolute top-3 right-3 flex h-6 w-6 items-center justify-center rounded-full transition-all duration-200",
                selected
                  ? "bg-primary text-white shadow-[0_4px_12px_rgba(0,0,0,0.3)] ring-2 ring-white/90"
                  : "bg-black/25 text-transparent ring-2 ring-white/85 backdrop-blur-md",
              )}
            >
              {selected && (
                <span key="checked" className="block animate-[iconPop_0.32s_cubic-bezier(0.2,1.4,0.4,1)]">
                  <Glyph kind="check" className="h-3.5 w-3.5" />
                </span>
              )}
            </span>
          )}

          {/* Top-right shared slot: idle hidden indicator, replaced by hover capsule */}
          {!archive.isVisible && !multiSelectMode && (
            <span
              title={t("archiveCard.hidden")}
              className="archive-hidden-indicator pointer-events-none absolute top-2.5 right-2.5 flex h-[26px] w-[26px] items-center justify-center rounded-[8px] bg-black/42 text-white/92 ring-1 ring-white/15 backdrop-blur-xl transition-all duration-200 group-hover:scale-90 group-hover:opacity-0"
            >
              <Glyph kind="eye-off" className="h-3.5 w-3.5" />
            </span>
          )}

          {!multiSelectMode && (
            <div
              className={cn(
                "archive-action-capsule pointer-events-none absolute top-2.5 right-2.5 flex translate-y-[-6px] scale-90 items-center gap-0.5 rounded-[10px] bg-glass/90 p-1 opacity-0 shadow-[0_10px_28px_-6px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.4)] ring-1 ring-fg/10 backdrop-blur-2xl saturate-150 dark:ring-white/10",
                "group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100",
              )}
            >
              {actionButtons.map((btn, index) => (
                <button
                  key={btn.key}
                  type="button"
                  onClick={(e) => {
                    // Pointer clicks should not leave focus inside the card (would keep the capsule pinned).
                    if (e.detail > 0) e.currentTarget.blur();
                    btn.onClick(e);
                  }}
                  title={btn.label}
                  aria-label={btn.label}
                  style={{ "--btn-index": index } as CSSProperties}
                  className={cn(
                    "archive-action-btn flex h-8 w-8 scale-50 items-center justify-center rounded-[8px] text-fg-secondary group-hover:scale-100",
                    btn.key === "delete"
                      ? "hover:bg-danger-soft hover:text-danger"
                      : "hover:bg-fg/[0.08] hover:text-fg",
                  )}
                >
                  <span
                    key={btn.key === "visibility" ? (archive.isVisible ? "on" : "off") : btn.key}
                    className={cn(
                      "block",
                      btn.key === "visibility" && "animate-[iconPop_0.3s_cubic-bezier(0.2,1.35,0.4,1)]",
                    )}
                  >
                    <Glyph kind={btn.icon} className="h-4 w-4" />
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Typography set directly on the image scrim */}
          <div className="absolute inset-x-0 bottom-0 z-10 px-3.5 pt-10 pb-3">
            <div className="flex items-baseline justify-between gap-2.5">
              <h3 className="min-w-0 flex-1 truncate text-[15px] leading-5 font-semibold tracking-[-0.015em] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]">
                <Highlighted text={title} query={searchQuery} onDark />
              </h3>
              {shortDate && (
                <span className="shrink-0 text-[11px] leading-4 tabular-nums text-white/78">{shortDate}</span>
              )}
            </div>

            {showFileName ? (
              <p className="mt-1 truncate font-mono text-[10px] text-white/60">
                <Highlighted text={archive.name} query={searchQuery} onDark />
              </p>
            ) : null}

            <p className="mt-0.5 truncate text-[12px] leading-4 text-white/78">
              <Highlighted text={levelName} query={searchQuery} onDark />
            </p>
          </div>
        </div>
      </article>

      {menuState &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={t("archiveCard.editLabel")}
            style={{ left: menuState.x, top: menuState.y, width: MENU_WIDTH }}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const next =
                  e.key === "ArrowDown"
                    ? (menuIndex + 1) % actionButtons.length
                    : (menuIndex - 1 + actionButtons.length) % actionButtons.length;
                setMenuIndex(next);
                itemRefs.current[next]?.focus({ preventScroll: true });
              }
            }}
            className="fixed z-[500] rounded-[16px] bg-glass/95 p-1.5 text-[12.5px] text-fg shadow-[0_24px_64px_-12px_rgba(0,0,0,0.34),0_4px_16px_-4px_rgba(0,0,0,0.12),inset_0_1px_0_rgba(255,255,255,0.3)] ring-1 ring-fg/10 backdrop-blur-2xl saturate-150"
          >
            {actionButtons.map((btn, index) => (
              <div key={btn.key}>
                {index === 2 && <div className="mx-2 my-1 h-px bg-line" />}
                <button
                  ref={(node) => {
                    itemRefs.current[index] = node;
                  }}
                  type="button"
                  role="menuitem"
                  onClick={btn.onClick}
                  onMouseEnter={() => setMenuIndex(index)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-fg outline-none transition-colors duration-100",
                    "hover:bg-primary/12 focus-visible:bg-primary/12",
                    btn.key === "delete" ? "hover:bg-danger-soft focus-visible:bg-danger-soft" : "",
                    menuIndex === index && (btn.key === "delete" ? "bg-danger-soft" : "bg-primary/12"),
                  )}
                >
                  <Glyph
                    kind={btn.icon}
                    className={cn("h-4 w-4", btn.key === "delete" ? "text-danger" : "text-fg-secondary")}
                  />
                  {btn.label}
                </button>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

export const ArchiveCard = memo(ArchiveCardImpl);
export default ArchiveCard;
