import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { t as translate, useI18n } from "@/i18n/loader";
import { cn } from "@/utils/ui/format";
import { useArchiveStore } from "@/stores/archiveStore";
import type { ArchiveData } from "@/types";
import { getLevelImage } from "@/utils/archive/level";
import { searchArchives, splitHighlightSegments } from "@/utils/archive/search";
import type { ArchiveSearchLabels, HighlightSegment } from "@/utils/archive/search";
import { createTween, easeChrome, easeOut, retargetTween, sampleTweensFrame } from "@/utils/ui/motion";
import { CornerDownLeft, EyeOff, FileArchive, Layers, ListFilter, X, type LucideIcon } from "lucide-react";
import SidebarGlyph from "@/components/layout/SidebarGlyph";
import { Icon } from "@/components/ui/Icon";
import { CHROME_DURATION_MS, SEARCH_LAYOUT, SIDEBAR_LAYOUT, TITLEBAR_HEIGHT } from "@/components/layout/chromeLayout";
import { getDockWidth, subscribeDockWidth } from "@/components/layout/dockGeometry";
import { useAppStore } from "@/stores/appStore";
import { useNexusStore } from "@/stores/nexusStore";
import type { NexusMod } from "@/services/mods/nexusService";
import { filterNexusMods } from "@/utils/nexus/catalog";
import { useTrashStore } from "@/stores/trashStore";
import type { TrashedArchive } from "@/domain/archive/models";
import { compactTrashDate, filterTrashArchives, normalizeTrashDifficulty } from "@/utils/archive/trash";
import { formatFileSize } from "@/utils/ui/format";

const CLOSED_HEIGHT = SEARCH_LAYOUT.closedHeight;
const ROW_HEIGHT = SEARCH_LAYOUT.rowHeight;
const ROW_SCREEN_TOP = (TITLEBAR_HEIGHT - ROW_HEIGHT) / 2;
const RESULTS_TOP = ROW_SCREEN_TOP + ROW_HEIGHT;
const FILTER_PANEL_HEIGHT = 160;
const TRASH_FILTER_PANEL_HEIGHT = 88;
const CLOSED_TOP = (TITLEBAR_HEIGHT - CLOSED_HEIGHT) / 2;
const OPEN_TOP = ROW_SCREEN_TOP;
const CONTENT_INSET = SEARCH_LAYOUT.contentInset; // equal visual inset on all four sides of the capsule
const RESULT_ROW_HEIGHT = SEARCH_LAYOUT.resultRowHeight;
const RESULT_LIST_PADDING = SEARCH_LAYOUT.resultListPadding;
const RESULT_GAP = SEARCH_LAYOUT.resultGap;
const EMPTY_INNER_HEIGHT = SEARCH_LAYOUT.emptyInnerHeight;
const RESULT_VIEWPORT_HEIGHT =
  SEARCH_LAYOUT.resultRowHeight * SEARCH_LAYOUT.maxResults +
  SEARCH_LAYOUT.resultGap * (SEARCH_LAYOUT.maxResults - 1) +
  SEARCH_LAYOUT.resultListPadding * 2;
const RESULT_STEP = SEARCH_LAYOUT.resultRowHeight + SEARCH_LAYOUT.resultGap;
const VIRTUAL_OVERSCAN = 3;
const CLUSTER_WIDTH = SEARCH_LAYOUT.clusterWidth;
const OPEN_WIDTH_CSS = `min(${SEARCH_LAYOUT.maxWidth}px, calc(100vw - 32px))`;
const MAX_RESULTS = SEARCH_LAYOUT.maxResults;
const MORPH_OPEN_MS = 320;
const MORPH_CLOSE_MS = 200;
// In-place view switches (results <-> filter) are shorter than the open morph and use an
// ease-out so the first frame already moves; the height settles just after the content.
const VIEW_SWITCH_MS = 200;
const HEIGHT_RETARGET_MS = 260;

/** Mirrors the `searchResultIn` keyframes — replayed via WAAPI so opening never remounts rows. */
const SEARCH_ROW_ENTER: Keyframe[] = [
  { opacity: 0, transform: "translate3d(0, 6px, 0)" },
  { opacity: 1, transform: "translate3d(0, 0, 0)" },
];

interface MorphController {
  setOpen: (open: boolean) => void;
  setTargetHeight: (height: number) => void;
  setFilterMode: (filterMode: boolean) => void;
  snapFilterMode: (filterMode: boolean) => void;
  /** Closed-state footprint: the dock's measured width. */
  setDockWidth: (width: number) => void;
  /** Sidebar inset; the closed capsule centres on the same axis the dock does. */
  setSidebarOffset: (offset: number) => void;
  dispose: () => void;
}

const DIFFICULTY_DOT: Record<string, string> = {
  easy: "bg-emerald-500",
  normal: "bg-sky-500",
  hard: "bg-amber-500",
  nightmare: "bg-rose-500",
};

const DIFFICULTY_OPTIONS = ["", "easy", "normal", "hard", "nightmare"] as const;
const VISIBILITY_OPTIONS = [
  { value: "", key: "archiveSearch.all" },
  { value: "visible", key: "archiveSearch.visible" },
  { value: "hidden", key: "archiveSearch.hidden" },
] as const;

// Facet labels repeat across archives (same level / difficulty / visibility), so translate each
// combination once per locale instead of four t() lookups per archive on every keystroke.
const labelCache = new Map<string, ArchiveSearchLabels>();
let labelCacheLocale = "";

function getArchiveLabels(archive: ArchiveData, locale: string): ArchiveSearchLabels {
  if (labelCacheLocale !== locale) {
    labelCache.clear();
    labelCacheLocale = locale;
  }
  const key = `${archive.currentLevel}|${archive.archiveDifficulty}|${archive.isVisible ? 1 : 0}`;
  const cached = labelCache.get(key);
  if (cached) return cached;
  const labels: ArchiveSearchLabels = {
    levelName: translate(`LevelName_Display.${archive.currentLevel}`, archive.currentLevel),
    difficulty: translate(`createArchive.difficultyLevels.${archive.archiveDifficulty}`, archive.archiveDifficulty),
    difficultyLong: translate(`archiveCard.${archive.archiveDifficulty}`, archive.archiveDifficulty),
    visibility: translate(archive.isVisible ? "archiveSearch.visible" : "archiveSearch.hidden"),
  };
  labelCache.set(key, labels);
  return labels;
}

const INLINE_GLYPHS = {
  close: X,
  "eye-off": EyeOff,
  layers: Layers,
  enter: CornerDownLeft,
  filter: ListFilter,
  file: FileArchive,
} satisfies Record<string, LucideIcon>;

function InlineIcon({ kind, className }: { kind: keyof typeof INLINE_GLYPHS; className?: string }) {
  return <Icon icon={INLINE_GLYPHS[kind]} className={className} />;
}
function HighlightedText({ segments }: { segments: HighlightSegment[] }) {
  return (
    <>
      {segments.map((segment, index) =>
        segment.matched ? (
          <mark key={index} className="rounded-mark bg-primary/15 px-0.5 text-fg">
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}

interface SearchResultRowProps {
  archive: ArchiveData;
  index: number;
  query: string;
  active: boolean;
  animateIn: boolean;
  delay: number;
  onHover: (index: number) => void;
  onOpen: (archive: ArchiveData) => void;
}

/**
 * One result row, memoized: moving the active item only re-renders the two rows whose
 * `active` flag flips, and typing only re-runs the (cheap) highlight segmentation.
 */
const SearchResultRow = memo(function SearchResultRow({
  archive,
  index,
  query,
  active,
  animateIn,
  delay,
  onHover,
  onOpen,
}: SearchResultRowProps) {
  const { t } = useI18n();
  const title = archive.displayName || archive.name;
  const levelName = t(`LevelName_Display.${archive.currentLevel}`, archive.currentLevel);
  const difficultyLabel = t(`createArchive.difficultyLevels.${archive.archiveDifficulty}`, archive.archiveDifficulty);

  // Each text is segmented once per (text, query) and reused by every span/mark in the row.
  const titleSegments = useMemo(() => splitHighlightSegments(title, query), [title, query]);
  const levelSegments = useMemo(() => splitHighlightSegments(levelName, query), [levelName, query]);
  const nameSegments = useMemo(() => splitHighlightSegments(archive.name, query), [archive.name, query]);
  const showFileName = archive.name !== title && nameSegments.some((segment) => segment.matched);

  return (
    <button
      id={`titlebar-search-option-${archive.id}`}
      data-search-row=""
      type="button"
      role="option"
      aria-selected={active}
      tabIndex={-1}
      title={archive.displayName ? `${archive.displayName} · ${archive.name}` : archive.name}
      onMouseDown={(e) => e.preventDefault()}
      onMouseMove={() => {
        if (!active) onHover(index);
      }}
      onClick={() => onOpen(archive)}
      style={{ animationDelay: `${delay}ms`, animationFillMode: "backwards" }}
      className={cn(
        "relative flex h-14 w-full items-center gap-3 overflow-hidden rounded-control px-2 text-left transition-colors duration-200 ease-out",
        animateIn && "animate-[searchResultIn_0.28s_cubic-bezier(0.32,0.72,0,1)]",
        active ? "bg-primary/[0.08]" : "bg-transparent",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-primary transition-opacity duration-200",
          active ? "opacity-100" : "opacity-0",
        )}
      />
      <span className="relative h-10 w-16 shrink-0 overflow-hidden rounded-control bg-surface-2 ring-1 ring-fg/[0.07]">
        <span className="absolute inset-0 flex items-center justify-center text-fg-tertiary/70">
          <InlineIcon kind="layers" className="h-4 w-4" />
        </span>
        <img
          src={getLevelImage(archive.currentLevel)}
          alt=""
          loading="eager"
          decoding="async"
          draggable={false}
          onLoad={(e) => {
            e.currentTarget.style.opacity = "";
          }}
          onError={(e) => {
            e.currentTarget.style.opacity = "0";
          }}
          className="relative h-full w-full object-cover"
        />
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1">
          <span className="truncate text-[13px] font-medium text-fg">
            <HighlightedText segments={titleSegments} />
          </span>
          {!archive.isVisible && (
            <span title={t("archiveSearch.hidden")} className="shrink-0 text-fg-tertiary">
              <InlineIcon kind="eye-off" className="h-3.5 w-3.5" />
            </span>
          )}
        </span>
        <span className="mt-1 flex items-center gap-1 text-[11px] text-fg-tertiary">
          <span className="truncate">
            <HighlightedText segments={levelSegments} />
          </span>
          <span aria-hidden="true" className="shrink-0 opacity-50">
            ·
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <span
              className={cn("h-1.5 w-1.5 rounded-full", DIFFICULTY_DOT[archive.archiveDifficulty] ?? "bg-fg-tertiary")}
            />
            <span>{difficultyLabel}</span>
          </span>
          {showFileName && (
            <>
              <span aria-hidden="true" className="shrink-0 opacity-40">
                ·
              </span>
              <span className="max-w-[110px] truncate font-mono text-[10px] opacity-85">
                <HighlightedText segments={nameSegments} />
              </span>
            </>
          )}
        </span>
      </span>

      <span
        aria-hidden="true"
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-control transition-opacity duration-100",
          active ? "bg-primary/15 text-primary opacity-100" : "opacity-0",
        )}
      >
        <InlineIcon kind="enter" className="h-3.5 w-3.5" />
      </span>
    </button>
  );
});

interface ModResultRowProps {
  mod: NexusMod;
  index: number;
  top: number;
  query: string;
  active: boolean;
  animateIn: boolean;
  delay: number;
  onHover: (index: number) => void;
  onOpen: (mod: NexusMod) => void;
}

/** Nexus result row: same capsule geometry as archive rows, mod cover + author/downloads. */
const ModResultRow = memo(function ModResultRow({
  mod,
  index,
  top,
  query,
  active,
  animateIn,
  delay,
  onHover,
  onOpen,
}: ModResultRowProps) {
  const { t, locale } = useI18n();
  const nameSegments = useMemo(() => splitHighlightSegments(mod.name, query), [mod.name, query]);
  const downloads = useMemo(
    () => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }),
    [locale],
  );

  return (
    <button
      id={`titlebar-search-mod-${mod.mod_id}`}
      data-search-row=""
      type="button"
      role="option"
      aria-selected={active}
      tabIndex={-1}
      title={mod.name}
      onMouseDown={(e) => e.preventDefault()}
      onMouseMove={() => {
        if (!active) onHover(index);
      }}
      onClick={() => onOpen(mod)}
      style={{ top, animationDelay: `${delay}ms`, animationFillMode: "backwards" }}
      className={cn(
        "absolute inset-x-0 flex h-14 items-center gap-3 overflow-hidden rounded-control px-2 text-left transition-colors duration-200 ease-out",
        animateIn && "animate-[searchResultIn_0.28s_cubic-bezier(0.32,0.72,0,1)]",
        active ? "bg-primary/[0.08]" : "bg-transparent",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-primary transition-opacity duration-200",
          active ? "opacity-100" : "opacity-0",
        )}
      />
      <span className="relative h-10 w-16 shrink-0 overflow-hidden rounded-control bg-surface-2 ring-1 ring-fg/[0.07]">
        <span className="absolute inset-0 flex items-center justify-center text-fg-tertiary/70">
          <InlineIcon kind="layers" className="h-4 w-4" />
        </span>
        {mod.cover_url && (
          <img
            src={mod.cover_url}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            onLoad={(e) => {
              e.currentTarget.style.opacity = "";
            }}
            onError={(e) => {
              e.currentTarget.style.opacity = "0";
            }}
            className="relative h-full w-full object-cover"
          />
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-fg">
          <HighlightedText segments={nameSegments} />
        </span>
        <span className="mt-1 flex items-center gap-1 text-[11px] text-fg-tertiary">
          <span className="truncate">{mod.author || t("mods.nexus.unknownAuthor")}</span>
          <span aria-hidden="true" className="shrink-0 opacity-50">
            ·
          </span>
          <span className="shrink-0 tabular-nums">{downloads.format(mod.downloads)}</span>
        </span>
      </span>

      <span
        aria-hidden="true"
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-control transition-opacity duration-100",
          active ? "bg-primary/15 text-primary opacity-100" : "opacity-0",
        )}
      >
        <InlineIcon kind="enter" className="h-3.5 w-3.5" />
      </span>
    </button>
  );
});

const TrashResultRow = memo(function TrashResultRow({
  item,
  index,
  query,
  active,
  animateIn,
  delay,
  onHover,
  onOpen,
}: {
  item: TrashedArchive;
  index: number;
  query: string;
  active: boolean;
  animateIn: boolean;
  delay: number;
  onHover: (index: number) => void;
  onOpen: (item: TrashedArchive) => void;
}) {
  const { t, locale } = useI18n();
  const nameSegments = useMemo(() => splitHighlightSegments(item.name, query), [item.name, query]);
  const difficultyKey = normalizeTrashDifficulty(item.difficulty);
  const difficultyLabel = difficultyKey ? t(`createArchive.difficultyLevels.${difficultyKey}`, item.difficulty) : "";
  const shortDate = compactTrashDate(item.date, locale, t("archiveCard.today"), t("archiveCard.yesterday"));

  return (
    <button
      id={`titlebar-search-trash-${item.id}`}
      data-search-row=""
      type="button"
      role="option"
      aria-selected={active}
      tabIndex={-1}
      title={item.name}
      onMouseDown={(e) => e.preventDefault()}
      onMouseMove={() => {
        if (!active) onHover(index);
      }}
      onClick={() => onOpen(item)}
      style={{ animationDelay: `${delay}ms`, animationFillMode: "backwards" }}
      className={cn(
        "relative flex h-14 w-full items-center gap-3 overflow-hidden rounded-control px-2 text-left transition-colors duration-200 ease-out",
        animateIn && "animate-[searchResultIn_0.28s_cubic-bezier(0.32,0.72,0,1)]",
        active ? "bg-primary/[0.08]" : "bg-transparent",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-primary transition-opacity duration-200",
          active ? "opacity-100" : "opacity-0",
        )}
      />
      <span className="relative flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded-control bg-surface-2 text-fg-tertiary ring-1 ring-fg/[0.07]">
        <InlineIcon kind="file" className="h-4 w-4" />
        {difficultyKey && DIFFICULTY_DOT[difficultyKey] && (
          <span
            className={cn(
              "absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full ring-1 ring-surface-2",
              DIFFICULTY_DOT[difficultyKey],
            )}
          />
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-fg">
          <HighlightedText segments={nameSegments} />
        </span>
        <span className="mt-1 flex items-center gap-1 text-[11px] text-fg-tertiary">
          {difficultyLabel && (
            <>
              <span className="truncate">{difficultyLabel}</span>
              <span aria-hidden="true" className="shrink-0 opacity-50">
                ·
              </span>
            </>
          )}
          <span className="shrink-0 tabular-nums">{formatFileSize(item.fileSize)}</span>
          {shortDate && (
            <>
              <span aria-hidden="true" className="shrink-0 opacity-50">
                ·
              </span>
              <span className="shrink-0">{shortDate}</span>
            </>
          )}
        </span>
      </span>

      <span
        aria-hidden="true"
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-control transition-opacity duration-100",
          active ? "bg-primary/15 text-primary opacity-100" : "opacity-0",
        )}
      >
        <InlineIcon kind="enter" className="h-3.5 w-3.5" />
      </span>
    </button>
  );
});

interface SearchFilterPanelProps {
  open: boolean;
  filterMode: boolean;
  difficulty: string;
  visibility: string;
  showVisibility: boolean;
  activeFilterCount: number;
  onClear: () => void;
  onSelectDifficulty: (value: string) => void;
  onSelectVisibility: (value: string) => void;
}

interface FilterSegmentOption {
  value: string;
  label: string;
}

/**
 * Segmented track with one sliding thumb. The thumb is a single surface that translates
 * between columns; text colors cross-fade underneath it, so the highlight reads as a
 * physical move instead of each option fading its own background in and out.
 * `p-1` / `gap-1` are 4px — the width calc below mirrors those two classes.
 */
function FilterSegmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly FilterSegmentOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const columns = options.length;
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  return (
    <div
      className="relative mt-2 grid h-8 gap-1 rounded-group bg-fg/[0.05] p-1"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      role="group"
      aria-label={label}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-control bg-elevated shadow-[0_1px_3px_rgba(0,0,0,0.12)] transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]"
        style={{
          width: `calc((100% - ${2 * 4 + (columns - 1) * 4}px) / ${columns})`,
          transform: `translateX(calc(${index * 100}% + ${index * 4}px))`,
        }}
      />
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value || "all"}
            type="button"
            aria-pressed={selected}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative z-10 h-6 rounded-control text-[12px] font-medium whitespace-nowrap transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
              selected ? "text-fg" : "text-fg-secondary hover:text-fg",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Filter view, memoized: query keystrokes never re-render its segmented buttons. */
const SearchFilterPanel = memo(function SearchFilterPanel({
  open,
  filterMode,
  difficulty,
  visibility,
  showVisibility,
  activeFilterCount,
  onClear,
  onSelectDifficulty,
  onSelectVisibility,
}: SearchFilterPanelProps) {
  const { t } = useI18n();
  const difficultyOptions: FilterSegmentOption[] = DIFFICULTY_OPTIONS.map((value) => ({
    value,
    label: value ? t(`createArchive.difficultyLevels.${value}`) : t("archiveSearch.all"),
  }));
  const visibilityOptions: FilterSegmentOption[] = VISIBILITY_OPTIONS.map((item) => ({
    value: item.value,
    label: t(item.key),
  }));

  return (
    <div
      aria-hidden={!open || !filterMode}
      inert={!open || !filterMode}
      style={{ height: showVisibility ? FILTER_PANEL_HEIGHT : TRASH_FILTER_PANEL_HEIGHT }}
      className="px-4 py-3 text-fg"
    >
      <div className="flex h-6 items-center justify-between">
        <span className="text-[11px] font-medium text-fg-tertiary">{t("archiveSearch.difficulty")}</span>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClear}
            className="h-6 rounded-control px-2 text-[11px] font-medium text-primary transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary/[0.08]"
          >
            {t("archiveSearch.clearFilters")}
          </button>
        )}
      </div>

      <FilterSegmented
        label={t("archiveSearch.difficulty")}
        options={difficultyOptions}
        value={difficulty}
        onChange={onSelectDifficulty}
      />

      {showVisibility && (
        <>
          <div className="mt-4 flex h-4 items-center text-[11px] leading-4 font-medium text-fg-tertiary">
            {t("archiveSearch.status")}
          </div>
          <FilterSegmented
            label={t("archiveSearch.status")}
            options={visibilityOptions}
            value={visibility}
            onChange={onSelectVisibility}
          />
        </>
      )}
    </div>
  );
});

export default function TitleBarSearch() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  // Search context is route-scoped: Mods binds nexusStore, Trash binds trashStore,
  // and archive pages keep their own local palette query.
  const isModsPage = location.pathname.startsWith("/mods");
  const isTrashPage = location.pathname === "/trash";
  const nexusCatalog = useNexusStore((s) => s.catalog);
  const nexusLoading = useNexusStore((s) => s.loading);
  const nexusTag = useNexusStore((s) => s.tag);
  const nexusQuery = useNexusStore((s) => s.query);
  const setNexusQuery = useNexusStore((s) => s.setQuery);

  const archives = useArchiveStore((s) => s.archives);
  const dataLoadComplete = useArchiveStore((s) => s.dataLoadComplete);
  const loadArchives = useArchiveStore((s) => s.load);
  const archiveDifficulty = useArchiveStore((s) => s.archiveDifficulty);
  const visibility = useArchiveStore((s) => s.visibility);
  const setArchiveDifficulty = useArchiveStore((s) => s.setArchiveDifficulty);
  const setVisibility = useArchiveStore((s) => s.setVisibility);

  const trashItems = useTrashStore((s) => s.items);
  const trashLoading = useTrashStore((s) => s.loading);
  const trashQuery = useTrashStore((s) => s.query);
  const trashDifficulty = useTrashStore((s) => s.difficulty);
  const setTrashQuery = useTrashStore((s) => s.setQuery);
  const setTrashDifficulty = useTrashStore((s) => s.setDifficulty);

  const activeDifficulty = isTrashPage ? trashDifficulty : archiveDifficulty;
  const activeFilterCount = isTrashPage
    ? Number(Boolean(trashDifficulty))
    : Number(Boolean(archiveDifficulty)) + Number(Boolean(visibility));

  const rootRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const elevationRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const contentClipRef = useRef<HTMLDivElement>(null);
  const resultsLayerRef = useRef<HTMLDivElement>(null);
  const filterLayerRef = useRef<HTMLDivElement>(null);
  const dividerRef = useRef<HTMLDivElement>(null);
  const clusterRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const rowEntrancesRef = useRef<Animation[]>([]);
  const wasOpenRef = useRef(false);
  const controllerRef = useRef<MorphController | null>(null);
  const openRef = useRef(false);
  const [skipRowAnim, setSkipRowAnim] = useState(false);

  const [open, setOpen] = useState(false);
  // Native child windows (such as the Nexus download embed) paint above the main
  // WebView, so pages hosting one listen for this event to yield the foreground.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("global-search-visibility", { detail: { open } }));
  }, [open]);
  const [filterMode, setFilterMode] = useState(false);
  const [archiveQuery, setArchiveQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadingData, setLoadingData] = useState(false);
  // Virtualised mod list: only the rows inside the viewport (plus overscan) are mounted.
  const [listScrollTop, setListScrollTop] = useState(0);
  const [listScrolled, setListScrolled] = useState(false);
  const scrollRafRef = useRef<number | null>(null);
  const lastWindowStartRef = useRef(-1);

  const sidebarVisible = useAppStore((s) => s.sidebarVisible);
  const sidebarPinned = useAppStore((s) => s.sidebarPinned);
  const sidebarOffset = sidebarVisible ? (sidebarPinned ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed) : 0;

  const openSearch = useCallback(() => {
    openRef.current = true;
    setSkipRowAnim(false);
    // Results view must be in place from the very first frame — never cross-fade in from
    // a filter view that was still fading out while the capsule collapsed.
    controllerRef.current?.snapFilterMode(false);
    setFilterMode(false);
    setOpen(true);
    setActiveIndex(0);
  }, []);

  const openFilterPanel = useCallback(() => {
    openRef.current = true;
    setSkipRowAnim(true);
    // Snap (not tween) to the filter view before the capsule opens, so the first frame is
    // already the filter panel: no results flash, no "open results then jump to filter".
    controllerRef.current?.snapFilterMode(true);
    setFilterMode(true);
    setOpen(true);
    setActiveIndex(0);
  }, []);

  // On the mods route the store query is the single source of truth. Closing the
  // capsule keeps that filter on the page grid; the clear button resets it.
  const closeSearch = useCallback(() => {
    openRef.current = false;
    setOpen(false);
    setFilterMode(false);
    setArchiveQuery("");
    setActiveIndex(0);
    inputRef.current?.blur();
  }, []);

  const exitFilterMode = useCallback(() => {
    setSkipRowAnim(true);
    setFilterMode(false);
  }, []);

  // Stable handlers keep the memoized filter panel out of the typing render path.
  const handleSelectDifficulty = useCallback(
    (value: string) => {
      if (isTrashPage) setTrashDifficulty(value);
      else setArchiveDifficulty(value);
      setActiveIndex(0);
    },
    [isTrashPage, setArchiveDifficulty, setTrashDifficulty],
  );

  const handleSelectVisibility = useCallback(
    (value: string) => {
      setVisibility(value);
      setActiveIndex(0);
    },
    [setVisibility],
  );

  const handleClearFilters = useCallback(() => {
    if (isTrashPage) {
      setTrashDifficulty("");
    } else {
      setArchiveDifficulty("");
      setVisibility("");
    }
    setActiveIndex(0);
  }, [isTrashPage, setArchiveDifficulty, setTrashDifficulty, setVisibility]);

  // Single Apple chrome ease-out (CHROME_TRANSITION) drives the capsule outline:
  // one-direction deceleration, no S-loop or bounce, interruptible mid-flight.
  // Content layers only ever use pure translate3d + opacity (cached bitmaps).
  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    const elevation = elevationRef.current;
    const row = rowRef.current;
    const contentClip = contentClipRef.current;
    const resultsLayer = resultsLayerRef.current;
    const filterLayer = filterLayerRef.current;
    const divider = dividerRef.current;
    const cluster = clusterRef.current;
    if (!surface || !elevation || !row || !contentClip || !resultsLayer || !filterLayer || !divider || !cluster) return;

    const progress = createTween(0);
    const openHeight = createTween(356);
    // Ease-out, not in-out: a view switch must move on the first frame, not ease in from zero.
    const mix = createTween(0, easeOut);
    // Sidebar inset, on the same curve the dock container's `left` transition uses.
    const state = useAppStore.getState();
    const initialOffset = state.sidebarVisible
      ? state.sidebarPinned
        ? SIDEBAR_LAYOUT.expanded
        : SIDEBAR_LAYOUT.collapsed
      : 0;
    const offsetTween = createTween(initialOffset, easeChrome);
    const tweens = [progress, openHeight, mix, offsetTween];

    let rafId: number | null = null;
    let resizeRafId: number | null = null;
    let vw = window.innerWidth;
    // Closed footprint is owned by the dock: identical width, identical right edge.
    // The offset slides on the SAME chrome curve the dock uses, so the two stay welded
    // instead of the search chasing a measured rect a frame late.
    let dockWidth = getDockWidth();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Last written frame inputs: redundant applyFrame() calls (layout effects, resize bursts while
    // settled) now cost one comparison instead of a full style/layout pass with identical values.
    let lastVw = Number.NaN;
    let lastProgress = Number.NaN;
    let lastHeight = Number.NaN;
    let lastMix = Number.NaN;
    let lastOpen = -1;
    let lastClipW = Number.NaN;
    let lastClipH = Number.NaN;
    let lastW = Number.NaN;
    let lastX = Number.NaN;

    const applyFrame = () => {
      const p = progress.value;
      const targetH = openHeight.value;
      const m = mix.value;
      const openNow = openRef.current;
      const openFlag = openNow ? 1 : 0;
      const fullW = Math.min(SEARCH_LAYOUT.maxWidth, vw - 32);
      // Falls back to the historical 248 before the dock has reported its width.
      const closedW = Math.max(96, Math.min(dockWidth || SEARCH_LAYOUT.closedWidth, vw - 32));
      const w = Math.max(32, closedW + (fullW - closedW) * p);
      const h = Math.max(16, CLOSED_HEIGHT + (targetH - CLOSED_HEIGHT) * p);
      const y = CLOSED_TOP + (OPEN_TOP - CLOSED_TOP) * p;
      // Closed, the capsule's right edge IS the dock's right edge. Open, it meets the
      // right edge of a window-centred capsule — so the open capsule always sits on the
      // window centre line. Interpolating the EDGE (not the centre) keeps the
      // expanded-sidebar case reading as "grow leftward": there the edge only creeps 14px,
      // while the collapsed case recentres by walking the edge right as the left unfolds.
      const offset = offsetTween.value;
      const dockRight = vw / 2 + offset / 2 + closedW / 2;
      const openRight = vw / 2 + fullW / 2;
      const rightEdge = dockRight + (openRight - dockRight) * p;
      const x = rightEdge - w;
      const capsuleBottom = y + h;
      const clipW = Math.max(0, w - 2);
      const clipH = Math.max(0, capsuleBottom - RESULTS_TOP - 1);

      const geometryChanged =
        vw !== lastVw ||
        p !== lastProgress ||
        targetH !== lastHeight ||
        clipW !== lastClipW ||
        clipH !== lastClipH ||
        w !== lastW ||
        x !== lastX;
      // Mix-driven layers are untouched while only the outline moves (opening/closing): rewriting
      // the same opacity/transform each frame needlessly re-dirties two composited layers.
      const openToggled = openFlag !== lastOpen;
      const mixChanged = m !== lastMix || openToggled;
      if (!geometryChanged && !openToggled && !mixChanged) return;

      lastVw = vw;
      lastProgress = p;
      lastHeight = targetH;
      lastMix = m;
      lastOpen = openFlag;
      lastClipW = clipW;
      lastClipH = clipH;
      lastW = w;
      lastX = x;

      if (geometryChanged || openToggled) {
        // Surface owns its own shape; elevation is a separate layer (see below).
        surface.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        surface.style.width = `${w}px`;
        surface.style.height = `${h}px`;
        // Swallows clicks only while closed: the capsule is as wide as the dock, so the
        // empty stretch right of the input must still open search instead of dead-ending.
        surface.style.pointerEvents = openNow ? "none" : "auto";

        // Elevation is only painted once the outline stops moving: a 40px blur re-rastered on
        // every resize frame is exactly the cost that starves the compositor. While hidden
        // (opacity 0) Chromium skips it entirely; on settle it rasterizes once and fades in.
        // Width-settled height tweaks (result count changes) still track, they are 1–2 frames.
        if (p === progress.to) {
          elevation.style.transform = `translate3d(${x}px, ${y}px, 0)`;
          elevation.style.width = `${w}px`;
          elevation.style.height = `${h}px`;
          if (targetH === openHeight.to) elevation.style.opacity = "1";
        }

        // Input row: pure translateX, fixed layout width, screen Y fixed at ROW_SCREEN_TOP.
        row.style.transform = `translate3d(${x}px, 0, 0)`;

        // Right controls ride the capsule right edge via translation only.
        cluster.style.transform = `translate3d(${x + w - CLUSTER_WIDTH - CONTENT_INSET}px, 0, 0)`;

        // Clip wrapper tracks the capsule interior every frame; children can never spill outside it.
        contentClip.style.transform = `translate3d(${x + 1}px, 0, 0)`;
        contentClip.style.width = `${clipW}px`;
        contentClip.style.height = `${clipH}px`;
        contentClip.style.pointerEvents = openNow ? "auto" : "none";

        divider.style.transform = `translate3d(${x + CONTENT_INSET}px, 0, 0) scaleX(${Math.max(0, w - CONTENT_INSET * 2)})`;
        divider.style.opacity = String(Math.min(1, Math.max(0, (capsuleBottom - RESULTS_TOP) / 16)));
      }

      if (mixChanged) {
        // Overlapping cross-fade: the incoming view starts at 5% while the outgoing view
        // is still ~93% opaque, so the two moves read as one gesture instead of
        // "fade out, pause, fade in". Both are pure continuous functions of `m`, so a
        // reversal mid-flight stays seamless.
        const resultsOpacity = Math.min(1, Math.max(0, 1 - m * 1.43));
        const filterOpacity = Math.min(1, Math.max(0, (m - 0.05) / 0.95));

        resultsLayer.style.opacity = String(resultsOpacity);
        resultsLayer.style.transform = `translate3d(0, ${-20 * m}px, 0)`;
        resultsLayer.style.pointerEvents = m < 0.5 && openNow ? "auto" : "none";

        filterLayer.style.opacity = String(filterOpacity);
        filterLayer.style.transform = `translate3d(0, ${26 * (1 - m)}px, 0)`;
        filterLayer.style.pointerEvents = m >= 0.5 && openNow ? "auto" : "none";
      }
    };

    const tick = (now: number) => {
      const done = sampleTweensFrame(tweens, now);
      applyFrame();
      if (done) {
        rafId = null;
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (reducedMotion) {
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = null;
        tweens.forEach((tween) => {
          tween.value = tween.to;
          tween.duration = 0;
        });
        applyFrame();
        return;
      }
      if (rafId === null) rafId = requestAnimationFrame(tick);
    };

    // Window drags fire resize far faster than the compositor paints: coalesce to one frame.
    const onResize = () => {
      if (resizeRafId !== null) return;
      resizeRafId = requestAnimationFrame(() => {
        resizeRafId = null;
        vw = window.innerWidth;
        applyFrame();
      });
    };

    applyFrame();
    window.addEventListener("resize", onResize);

    const controller: MorphController = {
      setOpen: (nextOpen) => {
        const now = performance.now();
        const duration = nextOpen ? MORPH_OPEN_MS : MORPH_CLOSE_MS;
        // Drop the elevation before the first moving frame; applyFrame brings it back on settle.
        if (!reducedMotion && progress.value !== (nextOpen ? 1 : 0)) elevation.style.opacity = "0";
        retargetTween(progress, nextOpen ? 1 : 0, now, duration);
        start();
      },
      setTargetHeight: (height) => {
        if (!openRef.current) {
          // Collapsing (or already closed): never chase a new height against the collapse —
          // that would make the capsule bulge on its way down. Adopt it silently once shut.
          if (progress.value === 0) {
            openHeight.value = height;
            openHeight.from = height;
            openHeight.to = height;
            openHeight.duration = 0;
            applyFrame();
          }
          return;
        }
        // First frame of an opening morph: start at the destination height, otherwise the
        // capsule would overshoot to a stale height before shrinking back.
        if (progress.value === 0) {
          openHeight.value = height;
          openHeight.from = height;
          openHeight.to = height;
          openHeight.duration = 0;
          applyFrame();
          return;
        }
        // Always retarget from current height — never reuse stale start/to mid-flight (causes jumps).
        retargetTween(openHeight, height, performance.now(), HEIGHT_RETARGET_MS);
        start();
      },
      setFilterMode: (nextFilterMode) => {
        const target = nextFilterMode ? 1 : 0;
        const distance = Math.abs(target - mix.value);
        // Distance-proportional duration: a half-way reversal finishes quickly and smoothly.
        const duration = Math.max(90, VIEW_SWITCH_MS * distance);
        retargetTween(mix, target, performance.now(), duration);
        start();
      },
      snapFilterMode: (nextFilterMode) => {
        const target = nextFilterMode ? 1 : 0;
        mix.value = target;
        mix.from = target;
        mix.to = target;
        mix.duration = 0;
        applyFrame();
      },
      setDockWidth: (width) => {
        if (width === dockWidth) return;
        dockWidth = width;
        // applyFrame() is idempotent per value, so redundant reports are free.
        applyFrame();
      },
      setSidebarOffset: (offset) => {
        // Same duration and easing as the dock container's `transition-[left]`.
        retargetTween(offsetTween, offset, performance.now(), CHROME_DURATION_MS);
        start();
      },
      dispose: () => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        if (resizeRafId !== null) cancelAnimationFrame(resizeRafId);
        window.removeEventListener("resize", onResize);
      },
    };
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Imperative subscriptions: dock width and sidebar inset change outside React's
  // render path, so the capsule reads them directly instead of re-rendering.
  useLayoutEffect(() => {
    const applyWidth = () => controllerRef.current?.setDockWidth(getDockWidth());
    applyWidth();
    return subscribeDockWidth(applyWidth);
  }, []);

  useLayoutEffect(() => {
    controllerRef.current?.setSidebarOffset(sidebarOffset);
  }, [sidebarOffset]);

  // Row entrance on the closing→opening edge only. The rows stay mounted (their thumbnails are
  // already decoded), so the stagger is replayed on the existing nodes instead of remounting the
  // whole listbox mid-morph — same keyframes, same delays, no DOM churn.
  useLayoutEffect(() => {
    if (!open) {
      for (const animation of rowEntrancesRef.current) animation.cancel();
      rowEntrancesRef.current = [];
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    if (skipRowAnim) return;

    const list = listboxRef.current;
    if (!list) return;
    list.querySelectorAll<HTMLElement>("[data-search-row]").forEach((row, index) => {
      rowEntrancesRef.current.push(
        row.animate(SEARCH_ROW_ENTER, {
          duration: 280,
          delay: index * 20,
          easing: "cubic-bezier(0.32,0.72,0,1)",
          fill: "backwards",
        }),
      );
    });
  }, [open, skipRowAnim]);

  useEffect(
    () => () => {
      for (const animation of rowEntrancesRef.current) animation.cancel();
      rowEntrancesRef.current = [];
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    const input = inputRef.current;
    // Pointer clicks focus natively at mousedown; only keyboard/shortcut opens need
    // programmatic focus, deferred past the first launch frame to avoid IME setup stalls.
    if (document.activeElement === input) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => input?.focus({ preventScroll: true }));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [open]);

  useEffect(() => {
    const onOpenRequest = (event: Event) => {
      const mode = (event as CustomEvent<{ mode?: string }>).detail?.mode;
      if (mode === "toggle" && openRef.current) closeSearch();
      else openSearch();
    };
    window.addEventListener("open-global-search", onOpenRequest);
    return () => window.removeEventListener("open-global-search", onOpenRequest);
  }, [closeSearch, openSearch]);

  useEffect(() => {
    if (openRef.current) closeSearch();
  }, [location.pathname, closeSearch]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) closeSearch();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, closeSearch]);

  useEffect(() => {
    if (!open || dataLoadComplete || isModsPage || isTrashPage) return;
    setLoadingData(true);
    void loadArchives({ silent: true }).finally(() => setLoadingData(false));
  }, [open, dataLoadComplete, isModsPage, isTrashPage, loadArchives]);

  // Leaving Trash releases its filters so another route never inherits them.
  useEffect(() => {
    if (!isTrashPage) {
      const trashState = useTrashStore.getState();
      if (trashState.query || trashState.difficulty || trashState.spotlightPath) trashState.resetSearch();
    }
  }, [isTrashPage]);

  const query = isModsPage ? nexusQuery : isTrashPage ? trashQuery : archiveQuery;

  // Nexus results are read from the shared store; make sure it is warm when the capsule opens.
  useEffect(() => {
    if (!open || !isModsPage) return;
    void useNexusStore.getState().initialize();
  }, [open, isModsPage]);

  // Leaving the mods page must not leave a stale filter on the next visit.
  useEffect(() => {
    if (!isModsPage) setNexusQuery("");
  }, [isModsPage, setNexusQuery]);

  // Facet pass and token pass are separate memos: typing no longer re-filters the whole list,
  // and changing a filter never re-runs the previous query against stale facets.
  const facetMatched = useMemo(() => {
    if (isTrashPage) return [];
    if (!archiveDifficulty && !visibility) return archives;
    return archives.filter((a) => {
      if (archiveDifficulty && a.archiveDifficulty !== archiveDifficulty) return false;
      if (visibility === "visible" && !a.isVisible) return false;
      if (visibility === "hidden" && a.isVisible) return false;
      return true;
    });
  }, [archives, archiveDifficulty, isTrashPage, visibility]);

  const results = useMemo(
    () => searchArchives(facetMatched, query, (archive) => getArchiveLabels(archive, locale), MAX_RESULTS),
    [facetMatched, query, locale],
  );

  // Mods page: same capsule, Nexus rows. Empty query lists the most downloaded mods.
  const modResults = useMemo(() => {
    if (!isModsPage) return [];
    return filterNexusMods(nexusCatalog?.mods ?? [], { query, tag: nexusTag, sort: "downloads" });
  }, [isModsPage, nexusCatalog, query, nexusTag]);

  const trashResults = useMemo(() => {
    if (!isTrashPage) return [];
    return filterTrashArchives(trashItems, { query, difficulty: trashDifficulty, sortBy: "recent", locale }).slice(
      0,
      MAX_RESULTS,
    );
  }, [isTrashPage, locale, query, trashDifficulty, trashItems]);

  const resultCount = isModsPage ? modResults.length : isTrashPage ? trashResults.length : results.length;
  const selectedIndex = resultCount === 0 ? -1 : Math.min(activeIndex, resultCount - 1);
  const showSkeleton = isModsPage
    ? nexusLoading && !nexusCatalog
    : isTrashPage
      ? trashLoading && trashItems.length === 0
      : loadingData && results.length === 0;

  // Original height formula for results; compact fixed height only while the filter panel is shown.
  const itemCount = showSkeleton ? MAX_RESULTS : Math.min(resultCount, MAX_RESULTS);

  // --- Mod list virtualisation -------------------------------------------------
  // A full Nexus catalog is ~130 rows; mounting them all makes the capsule scroll janky and
  // decodes every cover. Only the window under the viewport (plus overscan) is rendered.
  const modListHeight = Math.max(0, modResults.length * RESULT_STEP - RESULT_GAP);
  const clampedScrollTop = Math.min(
    listScrollTop,
    Math.max(0, modListHeight + RESULT_LIST_PADDING * 2 - RESULT_VIEWPORT_HEIGHT),
  );
  const modStartIndex = isModsPage ? Math.max(0, Math.floor(clampedScrollTop / RESULT_STEP) - VIRTUAL_OVERSCAN) : 0;
  const modEndIndex = isModsPage
    ? Math.min(
        modResults.length,
        Math.ceil((clampedScrollTop + RESULT_VIEWPORT_HEIGHT) / RESULT_STEP) + VIRTUAL_OVERSCAN,
      )
    : modResults.length;
  const visibleMods = isModsPage ? modResults.slice(modStartIndex, modEndIndex) : [];

  const handleListScroll = useCallback((event: React.UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      setListScrolled(true);
      // Re-render only when the window actually moves (every RESULT_STEP px), not on every pixel.
      const nextStart = Math.max(0, Math.floor(element.scrollTop / RESULT_STEP) - VIRTUAL_OVERSCAN);
      if (nextStart === lastWindowStartRef.current) return;
      lastWindowStartRef.current = nextStart;
      setListScrollTop(element.scrollTop);
    });
  }, []);

  useEffect(() => {
    lastWindowStartRef.current = -1;
    setListScrollTop(0);
    setListScrolled(false);
    if (listboxRef.current) listboxRef.current.scrollTop = 0;
  }, [query, isModsPage, open]);

  useEffect(
    () => () => {
      if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
    },
    [],
  );

  // Keyboard navigation walks the full mod list, so keep the active row inside the viewport.
  useLayoutEffect(() => {
    if (!open) return;
    const list = listboxRef.current;
    if (!list) return;
    const row = list.querySelector<HTMLElement>('[data-search-row][aria-selected="true"]');
    if (!row) {
      // The row is outside the rendered window — jump straight to it and let the next frame render it.
      if (selectedIndex >= 0 && list.scrollHeight > list.clientHeight) {
        list.scrollTop = Math.max(0, selectedIndex * RESULT_STEP - RESULT_LIST_PADDING);
      }
      return;
    }
    const listRect = list.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    if (rowRect.top < listRect.top) {
      list.scrollTop -= listRect.top - rowRect.top + RESULT_LIST_PADDING;
    } else if (rowRect.bottom > listRect.bottom) {
      list.scrollTop += rowRect.bottom - listRect.bottom + RESULT_LIST_PADDING;
    }
  }, [open, selectedIndex, resultCount, isModsPage]);
  const filterPanelHeight = isTrashPage ? TRASH_FILTER_PANEL_HEIGHT : FILTER_PANEL_HEIGHT;
  const openCardHeight = filterMode
    ? ROW_HEIGHT + filterPanelHeight
    : itemCount === 0
      ? ROW_HEIGHT + EMPTY_INNER_HEIGHT + RESULT_LIST_PADDING * 2
      : ROW_HEIGHT + RESULT_LIST_PADDING * 2 + RESULT_ROW_HEIGHT * itemCount + RESULT_GAP * (itemCount - 1);

  useLayoutEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    controller.setOpen(open);
    // Opening (or the result count changing while open) always targets the height of the view
    // that is about to be shown, so a closed→filter open never overshoots through results height.
    if (open) controller.setTargetHeight(openCardHeight);
  }, [open, openCardHeight]);

  useLayoutEffect(() => {
    controllerRef.current?.setFilterMode(filterMode);
  }, [filterMode]);

  const openArchive = useCallback(
    (archive: ArchiveData) => {
      closeSearch();
      navigate(`/edit-archive/${archive.id}`);
    },
    [closeSearch, navigate],
  );

  const openMod = useCallback(
    (mod: NexusMod) => {
      closeSearch();
      navigate(`/mods/${mod.mod_id}`);
    },
    [closeSearch, navigate],
  );

  const openTrash = useCallback(
    (item: TrashedArchive) => {
      useTrashStore.getState().spotlight(item.originalPath);
      closeSearch();
    },
    [closeSearch],
  );

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (filterMode) exitFilterMode();
      else closeSearch();
    } else if (event.key === "ArrowDown") {
      if (filterMode) return;
      event.preventDefault();
      if (resultCount > 0) setActiveIndex((index) => (index + 1) % resultCount);
    } else if (event.key === "ArrowUp") {
      if (filterMode) return;
      event.preventDefault();
      if (resultCount > 0) setActiveIndex((index) => (index - 1 + resultCount) % resultCount);
    } else if (event.key === "Enter") {
      if (filterMode) {
        event.preventDefault();
        exitFilterMode();
      } else if (isModsPage) {
        const mod = modResults[selectedIndex];
        if (mod) {
          event.preventDefault();
          openMod(mod);
        }
      } else if (isTrashPage) {
        const item = trashResults[selectedIndex];
        if (item) {
          event.preventDefault();
          openTrash(item);
        }
      } else if (selectedIndex >= 0 && results[selectedIndex]) {
        event.preventDefault();
        openArchive(results[selectedIndex]);
      }
    } else if (event.key === "Tab") {
      closeSearch();
    }
  };

  // Read once: the value is only the pre-morph placeholder — applyFrame() owns the
  // surface geometry from the first frame on.
  const [closedInitialWidth] = useState(() => {
    if (typeof window === "undefined") return SEARCH_LAYOUT.closedWidth;
    return Math.max(96, Math.min(getDockWidth() || SEARCH_LAYOUT.closedWidth, window.innerWidth - 32));
  });

  const searchPlaceholder = isModsPage
    ? t("titlebar.searchMods")
    : isTrashPage
      ? t("titlebar.searchTrash")
      : t("titlebar.searchPlaceholder");

  return (
    <>
      {/* Focus scrim: the whole window — titlebar included — drops back behind the capsule,
          so nothing on the chrome shifts tone against a dimmed background. Dim only: a backdrop
          blur here re-rasterises the whole window on every repaint above it (list scroll, hover). */}
      <div
        aria-hidden="true"
        onMouseDown={(e) => e.preventDefault()}
        className={cn(
          "fixed inset-0 z-[270] bg-overlay transition-[opacity,visibility] duration-150 ease-out motion-reduce:transition-none",
          open ? "visible opacity-100" : "invisible opacity-0",
        )}
      />

      <div
        ref={rootRef}
        data-tauri-drag-region="false"
        className="pointer-events-none fixed inset-x-0 top-0 z-[280] select-none"
      >
        {/* Elevation lives on its own layer: a 40px blur re-rastered on every resize frame is
            the single most expensive thing in the morph. It stays invisible (and unpainted)
            while the outline moves, then rasterizes once at the settled geometry and fades in. */}
        <div
          id="titlebar-search-elevation"
          ref={elevationRef}
          aria-hidden="true"
          style={{
            borderRadius: SEARCH_LAYOUT.radius,
            boxShadow: "0 16px 40px -14px rgba(0, 0, 0, 0.24), 0 2px 8px rgba(0, 0, 0, 0.04)",
            width: closedInitialWidth,
            height: CLOSED_HEIGHT,
          }}
          className="pointer-events-none fixed top-0 left-0 transition-opacity duration-150 ease-out"
        />

        <div
          id="titlebar-search-surface"
          ref={surfaceRef}
          aria-hidden="true"
          onClick={() => {
            if (!openRef.current) openSearch();
          }}
          style={{
            borderRadius: SEARCH_LAYOUT.radius,
            backgroundColor: "var(--bg-elevated)",
            border: "1px solid rgba(128, 122, 112, 0.22)",
            width: closedInitialWidth,
            height: CLOSED_HEIGHT,
          }}
          className={cn("fixed top-0 left-0", open ? "pointer-events-none" : "cursor-text")}
        />

        <div
          ref={dividerRef}
          aria-hidden="true"
          style={{ top: RESULTS_TOP - 1, opacity: 0, width: 1, transformOrigin: "0 0" }}
          className="pointer-events-none fixed left-0 h-px bg-line will-change-transform"
        />

        <div
          ref={rowRef}
          style={{ top: ROW_SCREEN_TOP, height: ROW_HEIGHT, width: OPEN_WIDTH_CSS }}
          className="pointer-events-none fixed left-0 z-10 flex items-center gap-2 pr-[96px] pl-3 will-change-transform"
        >
          <span
            onClick={() => {
              if (!open) openSearch();
            }}
            className="pointer-events-auto relative flex h-5 w-5 shrink-0 cursor-text items-center justify-center"
          >
            <span
              aria-hidden="true"
              className={cn(
                "absolute -inset-1 rounded-full bg-primary/12 transition-opacity duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)]",
                open ? "opacity-100" : "opacity-0",
              )}
            />
            <SidebarGlyph
              name="search"
              strokeWidth={1.85}
              className={cn(
                "relative h-4 w-4 transition-colors duration-200",
                open ? "text-primary" : "text-fg-tertiary",
              )}
            />
            {!open && !isModsPage && activeFilterCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-elevated"
              />
            )}
          </span>

          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls="titlebar-search-listbox"
            aria-autocomplete="list"
            aria-activedescendant={
              open && selectedIndex >= 0
                ? isModsPage
                  ? modResults[selectedIndex]
                    ? `titlebar-search-mod-${modResults[selectedIndex].mod_id}`
                    : undefined
                  : isTrashPage
                    ? trashResults[selectedIndex]
                      ? `titlebar-search-trash-${trashResults[selectedIndex].id}`
                      : undefined
                    : results[selectedIndex]
                      ? `titlebar-search-option-${results[selectedIndex].id}`
                      : undefined
                : undefined
            }
            aria-label={searchPlaceholder}
            value={query}
            readOnly={!open}
            onFocus={() => {
              if (!openRef.current) openSearch();
            }}
            onClick={() => {
              if (!openRef.current) openSearch();
            }}
            onChange={(e) => {
              const value = e.target.value;
              if (isModsPage) setNexusQuery(value);
              else if (isTrashPage) setTrashQuery(value);
              else setArchiveQuery(value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={searchPlaceholder}
            spellCheck={false}
            autoComplete="off"
            className={cn(
              "pointer-events-auto cursor-text bg-transparent text-[13px] font-normal text-fg outline-none placeholder:text-fg-tertiary",
              open ? "min-w-0 flex-1" : "w-[168px] shrink-0",
            )}
          />
        </div>

        {/* Clip wrapper tracks the capsule interior every frame; children can never spill outside it. */}
        <div
          ref={contentClipRef}
          style={{
            top: RESULTS_TOP,
            height: 0,
            overflow: "hidden",
            borderRadius: `0 0 ${SEARCH_LAYOUT.radius - 1}px ${SEARCH_LAYOUT.radius - 1}px`,
            contain: "layout paint",
          }}
          className="pointer-events-none fixed left-0 will-change-transform"
        >
          {/* On-demand filter panel: driven by shared scalar mix (interruptible in applyFrame). */}
          <div
            ref={filterLayerRef}
            data-search-view="filter"
            style={{ opacity: 0 }}
            className="absolute top-0 left-0 w-full will-change-transform"
          >
            <SearchFilterPanel
              open={open}
              filterMode={filterMode}
              difficulty={activeDifficulty}
              visibility={isTrashPage ? "" : visibility}
              showVisibility={!isTrashPage}
              activeFilterCount={activeFilterCount}
              onClear={handleClearFilters}
              onSelectDifficulty={handleSelectDifficulty}
              onSelectVisibility={handleSelectVisibility}
            />
          </div>

          <div
            ref={resultsLayerRef}
            data-search-view="results"
            style={{ opacity: 0 }}
            className="absolute top-0 left-0 w-full will-change-transform"
          >
            <div aria-hidden={!open || filterMode} inert={!open || filterMode}>
              {showSkeleton ? (
                <div className="space-y-2 p-2" aria-busy="true">
                  {[0, 1, 2, 3, 4].map((row) => (
                    <div key={row} className="flex h-14 items-center gap-3 rounded-control px-2">
                      <div className="h-10 w-16 shrink-0 animate-pulse rounded-control bg-fg/[0.06]" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3 w-2/5 animate-pulse rounded-full bg-fg/[0.07]" />
                        <div className="h-2.5 w-1/4 animate-pulse rounded-full bg-fg/[0.05]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : resultCount === 0 ? (
                <div className="p-2">
                  <div
                    style={{ height: EMPTY_INNER_HEIGHT }}
                    className="flex flex-col items-center justify-center gap-3 text-fg-tertiary"
                  >
                    <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-fg/[0.045]">
                      <SidebarGlyph name="search" strokeWidth={1.6} className="h-5 w-5 opacity-70" />
                      <span className="absolute h-[1.5px] w-5 rotate-45 rounded-full bg-fg-tertiary" />
                    </span>
                    <p className="text-[12px] text-fg-secondary">
                      {isModsPage ? t("mods.nexus.empty") : t("archiveSearch.noResults")}
                    </p>
                  </div>
                </div>
              ) : isModsPage ? (
                <div
                  ref={listboxRef}
                  id="titlebar-search-listbox"
                  role="listbox"
                  onScroll={handleListScroll}
                  style={{ maxHeight: RESULT_VIEWPORT_HEIGHT }}
                  className="search-scrollbar relative overflow-y-auto overscroll-contain p-2"
                >
                  <div className="relative" style={{ height: modListHeight }}>
                    {visibleMods.map((mod, offset) => {
                      const index = modStartIndex + offset;
                      return (
                        <ModResultRow
                          key={mod.mod_id}
                          mod={mod}
                          index={index}
                          top={index * RESULT_STEP}
                          query={query}
                          active={index === selectedIndex}
                          animateIn={!skipRowAnim && !listScrolled && index < MAX_RESULTS}
                          delay={Math.min(index, MAX_RESULTS) * 20}
                          onHover={setActiveIndex}
                          onOpen={openMod}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : isTrashPage ? (
                <div
                  ref={listboxRef}
                  id="titlebar-search-listbox"
                  role="listbox"
                  style={{ maxHeight: RESULT_VIEWPORT_HEIGHT }}
                  className="search-scrollbar relative overflow-y-auto overscroll-contain p-2"
                >
                  <div className="space-y-2">
                    {trashResults.map((item, index) => (
                      <TrashResultRow
                        key={item.originalPath}
                        item={item}
                        index={index}
                        query={query}
                        active={index === selectedIndex}
                        animateIn={!skipRowAnim}
                        delay={index * 20}
                        onHover={setActiveIndex}
                        onOpen={openTrash}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div
                  ref={listboxRef}
                  id="titlebar-search-listbox"
                  role="listbox"
                  style={{ maxHeight: RESULT_VIEWPORT_HEIGHT }}
                  className="search-scrollbar relative overflow-y-auto overscroll-contain p-2"
                >
                  <div className="space-y-2">
                    {results.map((archive, index) => (
                      <SearchResultRow
                        key={`${archive.id}-${archive.path}`}
                        archive={archive}
                        index={index}
                        query={query}
                        active={index === selectedIndex}
                        animateIn={!skipRowAnim}
                        delay={index * 20}
                        onHover={setActiveIndex}
                        onOpen={openArchive}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div
          ref={clusterRef}
          style={{ top: ROW_SCREEN_TOP, height: ROW_HEIGHT, width: CLUSTER_WIDTH }}
          className="pointer-events-none fixed left-0 z-20 flex items-center justify-end gap-1"
        >
          {/* Order matters: every optional control sits LEFT of the filter button, so opening
              (ESC) or typing (clear) never knocks the filter button sideways. */}
          {query && (open || isModsPage || isTrashPage) ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                if (isModsPage) setNexusQuery("");
                else if (isTrashPage) setTrashQuery("");
                else setArchiveQuery("");
                setActiveIndex(0);
                if (open) inputRef.current?.focus({ preventScroll: true });
              }}
              title={t("titlebar.clearSearch")}
              aria-label={t("titlebar.clearSearch")}
              className="pointer-events-auto flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-fg-tertiary transition-colors hover:bg-fg/[0.07] hover:text-fg"
            >
              <InlineIcon kind="close" className="h-3 w-3" />
            </button>
          ) : null}

          {/* Present from the very first open frame — no fade, no late pop-in. */}
          {open ? (
            <kbd
              aria-hidden="true"
              className="pointer-events-none flex h-4 shrink-0 items-center rounded-mark border border-fg/[0.09] bg-fg/[0.035] px-1 font-sans text-[9px] leading-none font-medium text-fg-tertiary"
            >
              ESC
            </kbd>
          ) : null}

          {/* Mods use tag filters instead; Trash exposes difficulty only. */}
          {!isModsPage && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                if (!openRef.current) {
                  // Closed → open straight into the filter view (never results first).
                  openFilterPanel();
                } else if (filterMode) {
                  exitFilterMode();
                } else {
                  setSkipRowAnim(true);
                  setFilterMode(true);
                }
                inputRef.current?.focus({ preventScroll: true });
              }}
              aria-label={t("archiveSearch.filter")}
              aria-expanded={open && filterMode}
              title={t("archiveSearch.filter")}
              className={cn(
                "relative flex h-5 w-5 shrink-0 items-center justify-center rounded-control pointer-events-auto transition-colors duration-150",
                filterMode || activeFilterCount > 0
                  ? "bg-primary/[0.12] text-primary"
                  : "text-fg-tertiary hover:bg-fg/[0.07] hover:text-fg",
              )}
            >
              <InlineIcon kind="filter" className="h-3.5 w-3.5" />
              {activeFilterCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-3 min-w-3 items-center justify-center rounded-full bg-primary px-0.5 text-[8px] leading-none font-semibold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
