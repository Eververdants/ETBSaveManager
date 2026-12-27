import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  KeyRound,
  LoaderCircle,
  PackageOpen,
  RotateCw,
} from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import { resolveNexusError } from "@/services/nexusService";
import { useNexusStore } from "@/stores/nexusStore";
import {
  collectNexusTagOptions,
  filterNexusMods,
  formatNexusRelativeTime,
  type NexusSortMode,
} from "@/utils/nexusCatalog";
import { nexusTagLabel } from "@/utils/nexusTags";
import { useGridFlow } from "@/hooks/useGridFlow";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";
import PopoverPanel from "@/components/ui/PopoverPanel";
import { ModCard, MOD_CARD_EXTRA_HEIGHT, ModCardSkeleton } from "./ModCard";
import ModPreviewDialog from "./ModPreviewDialog";

const QUICK_TAG_COUNT = 6;

function SortTrack({ value, onChange }: { value: NexusSortMode; onChange: (mode: NexusSortMode) => void }) {
  const { t } = useI18n();
  return (
    // Track width is derived, not picked: 2 × 64 (thumb) + 2 × 4 (inset) = 136.
    // The 4px inset is what keeps the nesting concentric — group 12 = control 8 + 4.
    <div className="relative grid h-8 w-[136px] shrink-0 grid-cols-2 rounded-group bg-fg/[0.055] p-1" role="group">
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1 left-1 h-6 w-16 rounded-control bg-elevated shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]",
          value === "downloads" ? "translate-x-0" : "translate-x-full",
        )}
      />
      {(["downloads", "updated"] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          aria-pressed={value === mode}
          onClick={() => onChange(mode)}
          className={cn(
            "relative z-10 h-6 rounded-control text-xs font-medium transition-colors duration-150",
            value === mode ? "text-fg" : "text-fg-secondary hover:text-fg",
          )}
        >
          {mode === "downloads" ? t("mods.nexus.sortPopular") : t("mods.nexus.sortUpdated")}
        </button>
      ))}
    </div>
  );
}

export default function NexusLibrary({ pathControl }: { pathControl?: ReactNode }) {
  const { t, locale } = useI18n();
  const keyStatus = useNexusStore((s) => s.keyStatus);
  const catalog = useNexusStore((s) => s.catalog);
  const busy = useNexusStore((s) => s.busy);
  const failed = useNexusStore((s) => s.failed);
  const query = useNexusStore((s) => s.query);
  const tag = useNexusStore((s) => s.tag);
  const sort = useNexusStore((s) => s.sort);
  const favoritesOnly = useNexusStore((s) => s.favoritesOnly);
  const favorites = useNexusStore((s) => s.favorites);
  const previewModId = useNexusStore((s) => s.previewModId);
  const setTag = useNexusStore((s) => s.setTag);
  const setSort = useNexusStore((s) => s.setSort);
  const toggleFavoritesOnly = useNexusStore((s) => s.toggleFavoritesOnly);
  const toggleFavorite = useNexusStore((s) => s.toggleFavorite);
  const setPreviewModId = useNexusStore((s) => s.setPreviewModId);
  const clearFilters = useNexusStore((s) => s.clearFilters);
  const initialize = useNexusStore((s) => s.initialize);
  const refresh = useNexusStore((s) => s.refresh);
  const saveKey = useNexusStore((s) => s.saveKey);
  const clearKey = useNexusStore((s) => s.clearKey);

  const [moreOpen, setMoreOpen] = useState(false);
  const [keyBar, setKeyBar] = useState(false);
  const [keyDraft, setKeyDraft] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const keyRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    if (!moreOpen && !keyBar) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (moreOpen && !moreRef.current?.contains(target)) setMoreOpen(false);
      if (keyBar && !keyRef.current?.contains(target)) setKeyBar(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoreOpen(false);
        setKeyBar(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [moreOpen, keyBar]);

  const labelTag = useCallback((name: string) => nexusTagLabel(name, t), [t]);
  const tagOptions = useMemo(() => collectNexusTagOptions(catalog?.mods ?? [], labelTag), [catalog, labelTag]);

  useEffect(() => {
    if (tag && tagOptions.length > 0 && !tagOptions.some((option) => option.name === tag)) {
      setTag(null);
    }
  }, [tag, tagOptions, setTag]);

  const visible = useMemo(
    () =>
      filterNexusMods(catalog?.mods ?? [], {
        query,
        tag,
        sort,
        favoritesOnly,
        favorites,
      }),
    [catalog, query, tag, sort, favoritesOnly, favorites],
  );

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const openPreview = useCallback((modId: number) => setPreviewModId(modId), [setPreviewModId]);
  const toggleModFavorite = useCallback((modId: number) => toggleFavorite(modId), [toggleFavorite]);

  const previewMod = useMemo(
    () => catalog?.mods.find((mod) => mod.mod_id === previewModId) ?? null,
    [catalog, previewModId],
  );

  // Continuous card geometry: sidebar glides and tag/sort changes never resize
  // a card through a non-monotonic CSS auto-fill reflow. Cover is exact 16:9.
  useGridFlow(gridRef, [visible], {
    minColumnWidth: 248,
    gap: 16,
    ratio: 9 / 16,
    extraHeight: MOD_CARD_EXTRA_HEIGHT,
  });

  const handleSaveKey = async () => {
    const key = keyDraft.trim();
    if (!key || savingKey) return;
    setSavingKey(true);
    try {
      await saveKey(key);
      setKeyDraft("");
      setKeyBar(false);
      notify.success(t("mods.nexus.keySaved"));
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    } finally {
      setSavingKey(false);
    }
  };

  const handleClearKey = async () => {
    try {
      await clearKey();
      setKeyDraft("");
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };

  const handleRefresh = async () => {
    try {
      await refresh();
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };

  const openLink = async (url: string) => {
    try {
      await openUrl(url);
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };

  const showLoading = !catalog && !failed;
  const needsKey = Boolean(catalog?.needs_key) || keyStatus?.configured === false;
  const showControls = !showLoading && !failed && !needsKey;
  const hasActiveFilters = Boolean(query.trim()) || Boolean(tag) || favoritesOnly;

  const quickTags = useMemo(() => tagOptions.slice(0, QUICK_TAG_COUNT).map((option) => option.name), [tagOptions]);
  const overflowActiveTag = tag && !quickTags.includes(tag) ? tag : null;

  const fieldClass =
    "h-9 rounded-control border border-line bg-surface px-3 text-xs text-fg placeholder:text-fg-tertiary focus:border-primary/40 focus:outline-none";
  const iconButton =
    "flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg disabled:opacity-40";
  const tagButton = (active: boolean) =>
    cn(
      "h-8 shrink-0 rounded-control px-2 text-xs font-medium transition-colors duration-150",
      active ? "bg-fg/[0.09] text-fg" : "text-fg-secondary hover:bg-fg/[0.045] hover:text-fg",
    );

  return (
    <section className="flex flex-col">
      {showLoading ? (
        <div
          className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,248px),1fr))] gap-4"
          aria-busy="true"
          aria-label={t("mods.nexus.loading")}
        >
          {Array.from({ length: 8 }).map((_, index) => (
            <ModCardSkeleton key={index} />
          ))}
        </div>
      ) : failed && !catalog ? (
        <div className="flex items-center justify-center gap-3 rounded-surface border border-line bg-surface py-16 text-xs text-fg-secondary">
          <span>{t("mods.nexus.error")}</span>
          <button
            type="button"
            onClick={() => void initialize()}
            className="inline-flex h-8 items-center gap-1 rounded-control bg-fg/[0.06] px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.1]"
          >
            <Icon icon={RotateCw} className="h-3.5 w-3.5" />
            {t("mods.nexus.refresh")}
          </button>
        </div>
      ) : needsKey ? (
        <div className="mx-auto mt-6 flex w-full max-w-md flex-col rounded-surface border border-line bg-surface p-6 shadow-card">
          <span className="flex h-10 w-10 items-center justify-center rounded-control bg-primary/10 text-primary">
            <Icon icon={KeyRound} className="h-5 w-5" />
          </span>
          <p className="mt-4 text-sm leading-6 text-fg">{t("mods.nexus.needsKey")}</p>
          <div className="mt-4 flex items-center gap-2">
            <input
              type="password"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleSaveKey();
              }}
              placeholder={t("mods.nexus.keyPlaceholder")}
              aria-label={t("mods.nexus.keyPlaceholder")}
              className={cn(fieldClass, "min-w-0 flex-1 font-mono")}
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="button"
              disabled={!keyDraft.trim() || savingKey}
              onClick={() => void handleSaveKey()}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-control bg-primary px-4 text-xs font-medium text-white transition-colors duration-150 hover:bg-primary-hover disabled:opacity-40"
            >
              {savingKey && <Icon icon={LoaderCircle} className="h-3.5 w-3.5" spin />}
              {t("mods.nexus.save")}
            </button>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-fg-tertiary">
            <span>{t("mods.nexus.keyLocalOnly")}</span>
            <button
              type="button"
              onClick={() => void openLink("https://www.nexusmods.com/users/myaccount?tab=api%20access")}
              className="inline-flex shrink-0 items-center gap-1 rounded-control transition-colors duration-150 hover:text-fg"
            >
              {t("mods.nexus.getKey")}
              <Icon icon={ArrowUpRight} className="h-3 w-3" />
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Single compact toolbar: tags on the left, path/sort/favorites/refresh/key on the right.
              No page-level duplicate header (the titlebar already names the page). */}
          <div className="flex items-center gap-2">
            {/* Only the tag chips scroll horizontally, and they keep their natural width so
                "更多" sits directly after the last chip. The menu itself is a sibling of this
                scroller, so opening it can neither be clipped nor scroll the strip. */}
            {/* Negative margin cancels the padding, so the strip can carry the 4px a
                focus ring needs (2px outline + 2px offset) without growing the row. */}
            <div className="search-scrollbar -my-1 flex min-w-0 items-center gap-1 overflow-x-auto py-1">
              <button
                type="button"
                aria-pressed={tag === null}
                onClick={() => setTag(null)}
                className={tagButton(tag === null)}
              >
                {t("mods.nexus.allTypes")}
              </button>
              {quickTags.map((name) => {
                const active = tag === name;
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTag(active ? null : name)}
                    className={tagButton(active)}
                  >
                    {nexusTagLabel(name, t)}
                  </button>
                );
              })}
              {overflowActiveTag && (
                <button type="button" aria-pressed="true" onClick={() => setTag(null)} className={tagButton(true)}>
                  {nexusTagLabel(overflowActiveTag, t)}
                </button>
              )}
            </div>

            <div ref={moreRef} className="relative shrink-0">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((open) => !open)}
                className={cn(tagButton(false), "inline-flex items-center gap-1")}
              >
                {t("mods.nexus.more")}
                <Icon
                  icon={ChevronDown}
                  className={cn("h-3 w-3 opacity-60 transition-transform duration-150", moreOpen && "rotate-180")}
                />
              </button>

              <PopoverPanel open={moreOpen} className="w-60" align="left">
                <div
                  role="listbox"
                  className="menu-scrollbar max-h-72 overflow-y-auto overscroll-contain rounded-surface border border-fg/12 bg-elevated py-2 pl-2 shadow-card-hover"
                >
                  {tagOptions.map((option) => {
                    const selected = tag === option.name;
                    return (
                      <button
                        key={option.name}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          setTag(selected ? null : option.name);
                          setMoreOpen(false);
                        }}
                        className={cn(
                          "flex h-8 w-full items-center gap-2 rounded-control px-2 text-xs transition-colors duration-150",
                          selected ? "bg-fg/[0.06] text-fg" : "text-fg-secondary hover:bg-fg/[0.05]",
                        )}
                      >
                        <span className="truncate">{nexusTagLabel(option.name, t)}</span>
                        <span className="ml-auto shrink-0 text-[11px] tabular-nums text-fg-tertiary">
                          {option.count}
                        </span>
                        <Icon icon={Check} className={cn("h-3 w-3 shrink-0", selected ? "opacity-100" : "opacity-0")} />
                      </button>
                    );
                  })}
                </div>
              </PopoverPanel>
            </div>

            <div className="min-w-2 flex-1" aria-hidden="true" />

            <div className="flex shrink-0 items-center gap-1">
              {pathControl}
              {showControls && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRefresh()}
                    title={t("mods.nexus.refresh")}
                    aria-label={t("mods.nexus.refresh")}
                    className={iconButton}
                  >
                    <Icon icon={RotateCw} className="h-4 w-4" spin={busy} />
                  </button>
                  <div ref={keyRef} className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        setKeyBar((open) => !open);
                      }}
                      title={t("mods.nexus.settings")}
                      aria-label={t("mods.nexus.settings")}
                      aria-expanded={keyBar}
                      className={cn(iconButton, keyBar && "bg-fg/[0.08] text-fg")}
                    >
                      <Icon icon={KeyRound} className="h-4 w-4" />
                    </button>

                    <PopoverPanel open={keyBar} className="w-80">
                      <div className="rounded-surface border border-fg/12 bg-elevated p-2 shadow-card-hover">
                        <p className="text-xs text-fg-tertiary">
                          {keyStatus?.key_hint
                            ? t("mods.nexus.keyHint", { hint: keyStatus.key_hint })
                            : t("mods.nexus.keyMissingHint")}
                          {keyStatus?.user_name ? ` · ${keyStatus.user_name}` : ""}
                        </p>
                        <input
                          type="password"
                          value={keyDraft}
                          onChange={(e) => setKeyDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleSaveKey();
                          }}
                          placeholder={t("mods.nexus.keyReplace")}
                          aria-label={t("mods.nexus.keyReplace")}
                          className={cn(fieldClass, "mt-2 h-8 w-full font-mono")}
                          autoComplete="off"
                          spellCheck={false}
                        />
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => void openLink("https://www.nexusmods.com/users/myaccount?tab=api%20access")}
                            className="inline-flex h-8 items-center gap-1 rounded-control px-2 text-xs text-fg-tertiary transition-colors duration-150 hover:text-fg"
                          >
                            {t("mods.nexus.getKey")}
                            <Icon icon={ArrowUpRight} className="h-3 w-3" />
                          </button>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleClearKey()}
                              className="inline-flex h-8 items-center rounded-control px-2 text-xs text-fg-tertiary transition-colors duration-150 hover:bg-danger-soft hover:text-danger"
                            >
                              {t("mods.nexus.clear")}
                            </button>
                            <button
                              type="button"
                              disabled={!keyDraft.trim() || savingKey}
                              onClick={() => void handleSaveKey()}
                              className="inline-flex h-8 items-center justify-center gap-1 rounded-control bg-primary px-3 text-xs font-medium text-white transition-colors duration-150 hover:bg-primary-hover disabled:opacity-40"
                            >
                              {savingKey && <Icon icon={LoaderCircle} className="h-3 w-3" spin />}
                              {t("mods.nexus.save")}
                            </button>
                          </div>
                        </div>
                      </div>
                    </PopoverPanel>
                  </div>
                </>
              )}
              <button
                type="button"
                onClick={toggleFavoritesOnly}
                aria-pressed={favoritesOnly}
                title={t("mods.nexus.favoritesOnly")}
                aria-label={t("mods.nexus.favoritesOnly")}
                className={cn(
                  iconButton,
                  favoritesOnly ? "bg-primary/12 text-primary hover:bg-primary/16 hover:text-primary" : "",
                )}
              >
                <Icon icon={Bookmark} className={cn("h-4 w-4", favoritesOnly && "fill-current")} />
              </button>
              <SortTrack value={sort} onChange={setSort} />
            </div>
          </div>

          {/* Slots deliberately carry no `content-visibility`. That property implies
              paint containment, which clips at the slot box — and the slot box is
              exactly the card, so the card's drop shadow could never paint outside
              and only its hairline survived, reading as a border stuck on the
              rounded corners. Measured at 127 cards: scroll frame p95 was 7.8ms with
              it and 7.4ms without, so there is nothing to trade away. */}
          <div ref={gridRef} className="relative mt-4">
            {visible.map((mod) => (
              <div key={mod.mod_id} data-card-slot={String(mod.mod_id)} className="absolute top-0 left-0">
                <ModCard
                  mod={mod}
                  favorite={favoriteSet.has(mod.mod_id)}
                  onOpen={openPreview}
                  onToggleFavorite={toggleModFavorite}
                />
              </div>
            ))}
          </div>

          {visible.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-surface bg-fg/[0.04] text-fg-tertiary">
                <Icon icon={PackageOpen} className="h-6 w-6" />
              </span>
              <p className="mt-3 text-xs text-fg-secondary">{t("mods.nexus.empty")}</p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-4 h-8 rounded-control bg-fg/[0.06] px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.1]"
                >
                  {t("mods.nexus.clearFilters")}
                </button>
              )}
            </div>
          )}

          <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 text-[11px] text-fg-tertiary">
            <span className="truncate">
              {catalog?.fetched_at
                ? t("mods.nexus.cachedAgo", { time: formatNexusRelativeTime(catalog.fetched_at, locale) })
                : ""}
            </span>
            <button
              type="button"
              onClick={() => void openLink(catalog?.game_url ?? "https://www.nexusmods.com/escapethebackrooms")}
              className="inline-flex items-center gap-1 rounded-control px-2 transition-colors duration-150 hover:text-fg"
            >
              {t("mods.nexus.openSite")}
              <Icon icon={ArrowUpRight} className="h-3 w-3" />
            </button>
          </footer>
        </>
      )}

      <ModPreviewDialog
        mod={previewMod}
        onClose={() => setPreviewModId(null)}
        onSelectTag={(nextTag) => {
          setTag(nextTag);
          setPreviewModId(null);
        }}
      />
    </section>
  );
}
