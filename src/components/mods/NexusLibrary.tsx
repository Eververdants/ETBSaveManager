import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowUpRight, Check, ChevronDown, Download, KeyRound, LoaderCircle, Package, RotateCw } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import { resolveNexusError, type NexusMod } from "@/services/nexusService";
import { useNexusStore } from "@/stores/nexusStore";
import { nexusTagLabel } from "@/utils/nexusTags";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

type SortMode = "downloads" | "updated";

function SortTrack({ value, onChange }: { value: SortMode; onChange: (mode: SortMode) => void }) {
  const { t } = useI18n();
  return (
    <div className="relative inline-flex shrink-0 rounded-group bg-fg/[0.06] p-1" role="group">
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1 left-1 h-7 w-16 rounded-control bg-elevated shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]",
          value === "downloads" ? "translate-x-0" : "translate-x-16",
        )}
      />
      {(["downloads", "updated"] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          aria-pressed={value === mode}
          onClick={() => onChange(mode)}
          className={cn(
            "relative z-10 h-7 w-16 rounded-control text-[11px] font-medium transition-colors duration-150",
            value === mode ? "text-fg" : "text-fg-secondary hover:text-fg",
          )}
        >
          {mode === "downloads" ? t("mods.nexus.sortPopular") : t("mods.nexus.sortUpdated")}
        </button>
      ))}
    </div>
  );
}

function TypeFilter({
  value,
  options,
  onSelect,
}: {
  value: string | null;
  options: { name: string; count: number }[];
  onSelect: (tag: string | null) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "inline-flex h-9 max-w-44 items-center gap-1.5 rounded-control border px-2.5 text-xs transition-colors duration-150",
          value
            ? "border-line-strong bg-fg/[0.05] text-fg"
            : "border-line text-fg-secondary hover:bg-fg/[0.05] hover:text-fg",
        )}
      >
        <span className="truncate">{value ? nexusTagLabel(value, t) : t("mods.nexus.allTypes")}</span>
        <Icon
          icon={ChevronDown}
          className={cn("h-3 w-3 shrink-0 opacity-60 transition-transform duration-150", open && "rotate-180")}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="search-scrollbar absolute top-full right-0 z-20 mt-1.5 max-h-[264px] w-56 overflow-y-auto overscroll-contain rounded-surface border border-line bg-elevated p-1 shadow-card-hover"
        >
          <button
            type="button"
            role="option"
            aria-selected={value === null}
            onClick={() => {
              onSelect(null);
              setOpen(false);
            }}
            className={cn(
              "flex h-8 w-full items-center gap-2 rounded-control px-2 text-xs transition-colors duration-150",
              value === null ? "bg-fg/[0.06] text-fg" : "text-fg-secondary hover:bg-fg/[0.05]",
            )}
          >
            <span className="truncate">{t("mods.nexus.allTypes")}</span>
            <Icon
              icon={Check}
              className={cn("ml-auto h-3 w-3 shrink-0", value === null ? "opacity-100" : "opacity-0")}
            />
          </button>
          {options.map((option) => (
            <button
              key={option.name}
              type="button"
              role="option"
              aria-selected={value === option.name}
              onClick={() => {
                onSelect(option.name);
                setOpen(false);
              }}
              className={cn(
                "flex h-8 w-full items-center gap-2 rounded-control px-2 text-xs transition-colors duration-150",
                value === option.name ? "bg-fg/[0.06] text-fg" : "text-fg-secondary hover:bg-fg/[0.05]",
              )}
            >
              <span className="truncate">{nexusTagLabel(option.name, t)}</span>
              <span className="ml-auto shrink-0 text-[10px] tabular-nums text-fg-tertiary">{option.count}</span>
              <Icon
                icon={Check}
                className={cn("h-3 w-3 shrink-0", value === option.name ? "opacity-100" : "opacity-0")}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ModCard({ mod, onOpen }: { mod: NexusMod; onOpen: () => void }) {
  const { t, locale } = useI18n();
  const [broken, setBroken] = useState(false);
  const downloads = useMemo(
    () => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }),
    [locale],
  );

  return (
    <button
      type="button"
      onClick={onOpen}
      title={`${mod.name}${mod.author ? ` — ${mod.author}` : ""}`}
      className="group flex flex-col overflow-hidden rounded-surface border border-line bg-surface text-left shadow-card transition-[border-color,box-shadow] duration-200 hover:border-line-strong hover:shadow-card-hover"
    >
      <span className="relative block aspect-video overflow-hidden bg-surface-2">
        {mod.cover_url && !broken ? (
          <img
            src={mod.cover_url}
            alt=""
            loading="lazy"
            onError={() => setBroken(true)}
            className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out motion-safe:group-hover:scale-[1.04]"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-fg-tertiary">
            <Icon icon={Package} className="h-6 w-6" />
          </span>
        )}
        {mod.tags[0] && (
          <span className="absolute top-2 left-2 max-w-[calc(100%-3.5rem)] truncate rounded-mark bg-black/55 px-1.5 py-0.5 text-[10px] leading-4 font-medium text-white">
            {nexusTagLabel(mod.tags[0], t)}
          </span>
        )}
        <span className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-control bg-black/45 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100">
          <Icon icon={ArrowUpRight} className="h-3.5 w-3.5" />
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-1 p-3">
        <span className="line-clamp-2 text-sm leading-5 font-medium text-fg">{mod.name}</span>
        <span className="mt-auto flex items-center gap-1 text-[11px] text-fg-tertiary">
          <span className="truncate">{mod.author || t("mods.nexus.unknownAuthor")}</span>
          <span aria-hidden="true">·</span>
          <Icon icon={Download} className="h-3 w-3 shrink-0" />
          <span className="shrink-0 tabular-nums">{downloads.format(mod.downloads)}</span>
        </span>
      </span>
    </button>
  );
}

export default function NexusLibrary() {
  const { t, locale } = useI18n();
  const keyStatus = useNexusStore((s) => s.keyStatus);
  const catalog = useNexusStore((s) => s.catalog);
  const busy = useNexusStore((s) => s.busy);
  const failed = useNexusStore((s) => s.failed);
  const query = useNexusStore((s) => s.query);
  const tag = useNexusStore((s) => s.tag);
  const setTag = useNexusStore((s) => s.setTag);
  const initialize = useNexusStore((s) => s.initialize);
  const refresh = useNexusStore((s) => s.refresh);
  const saveKey = useNexusStore((s) => s.saveKey);
  const clearKey = useNexusStore((s) => s.clearKey);

  const [sort, setSort] = useState<SortMode>("downloads");
  const [keyBar, setKeyBar] = useState(false);
  const [keyDraft, setKeyDraft] = useState("");
  const [savingKey, setSavingKey] = useState(false);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  const relative = useMemo(() => new Intl.RelativeTimeFormat(locale, { numeric: "auto" }), [locale]);
  const ago = useCallback(
    (ts: number) => {
      if (!ts) return "";
      const diff = ts * 1000 - Date.now();
      const abs = Math.abs(diff);
      if (abs < 60 * 60 * 1000) return relative.format(Math.round(diff / 60000), "minute");
      if (abs < 24 * 60 * 60 * 1000) return relative.format(Math.round(diff / 3600000), "hour");
      if (abs < 30 * 24 * 60 * 60 * 1000) return relative.format(Math.round(diff / 86400000), "day");
      if (abs < 365 * 24 * 60 * 60 * 1000) return relative.format(Math.round(diff / (30 * 86400000)), "month");
      return relative.format(Math.round(diff / (365 * 86400000)), "year");
    },
    [relative],
  );

  const visible = useMemo(() => {
    const list = catalog?.mods ?? [];
    const needle = query.trim().toLowerCase();
    const filtered = list.filter((m) => {
      if (tag && !m.tags.includes(tag)) return false;
      if (!needle) return true;
      return m.name.toLowerCase().includes(needle) || (m.author ?? "").toLowerCase().includes(needle);
    });
    return [...filtered].sort((a, b) =>
      sort === "downloads" ? b.downloads - a.downloads : b.updated_ts - a.updated_ts,
    );
  }, [catalog, query, tag, sort]);

  const tagOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const mod of catalog?.mods ?? []) {
      for (const name of mod.tags) {
        if (!name) continue;
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [catalog]);

  // A refresh can drop the selected tag; fall back to "all types" instead of an empty grid.
  useEffect(() => {
    if (tag && tagOptions.length > 0 && !tagOptions.some((option) => option.name === tag)) {
      setTag(null);
    }
  }, [tag, tagOptions, setTag]);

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
      setKeyBar(true);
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

  const fieldClass =
    "h-9 rounded-control border border-line bg-surface px-2.5 text-xs text-fg placeholder:text-fg-tertiary focus:border-primary/40 focus:outline-none";
  const iconButton =
    "flex h-9 w-9 items-center justify-center rounded-control text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg disabled:opacity-40";
  const primarySmall =
    "inline-flex h-9 items-center justify-center rounded-control bg-primary px-3 text-xs font-medium text-white transition-colors duration-150 hover:bg-primary-hover disabled:opacity-40";

  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-sm font-semibold text-fg">{t("mods.nexus.title")}</h2>
        {!showLoading && !needsKey && (
          <span className="text-xs text-fg-tertiary">{t("mods.nexus.count", { count: visible.length })}</span>
        )}

        {!showLoading && !needsKey && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <TypeFilter value={tag} options={tagOptions} onSelect={setTag} />
            <SortTrack value={sort} onChange={setSort} />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRefresh()}
              title={t("mods.nexus.refresh")}
              aria-label={t("mods.nexus.refresh")}
              className={iconButton}
            >
              <Icon icon={RotateCw} className="h-3.5 w-3.5" spin={busy} />
            </button>
            <button
              type="button"
              onClick={() => setKeyBar((v) => !v)}
              title={t("mods.nexus.settings")}
              aria-label={t("mods.nexus.settings")}
              aria-pressed={keyBar}
              className={cn(iconButton, keyBar && "bg-fg/[0.08] text-fg")}
            >
              <Icon icon={KeyRound} className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </header>

      {showLoading ? (
        <div className="flex items-center justify-center gap-2.5 rounded-surface border border-line bg-surface px-4 py-10 text-xs text-fg-secondary shadow-card">
          <Icon icon={LoaderCircle} className="h-4 w-4 text-primary" spin />
          {t("mods.nexus.loading")}
        </div>
      ) : failed && !catalog ? (
        <div className="flex items-center justify-between gap-3 rounded-surface border border-line bg-surface px-4 py-4 text-xs text-fg-secondary shadow-card">
          {t("mods.nexus.error")}
          <button
            type="button"
            onClick={() => void initialize()}
            className="inline-flex h-8 items-center rounded-control px-2.5 text-xs text-fg transition-colors duration-150 hover:bg-fg/[0.06]"
          >
            {t("mods.nexus.refresh")}
          </button>
        </div>
      ) : needsKey ? (
        <div className="flex flex-col gap-3 rounded-surface border border-line bg-surface p-4 shadow-card">
          <p className="text-sm text-fg-secondary">{t("mods.nexus.needsKey")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="password"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleSaveKey();
              }}
              placeholder={t("mods.nexus.keyPlaceholder")}
              aria-label={t("mods.nexus.keyPlaceholder")}
              className={cn(fieldClass, "w-full max-w-sm")}
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="button"
              disabled={!keyDraft.trim() || savingKey}
              onClick={() => void handleSaveKey()}
              className={primarySmall}
            >
              {savingKey && <Icon icon={LoaderCircle} className="mr-1 h-3.5 w-3.5" spin />}
              {t("mods.nexus.save")}
            </button>
            <button
              type="button"
              onClick={() => void openLink("https://www.nexusmods.com/users/myaccount?tab=api%20access")}
              className="inline-flex h-9 items-center gap-1 rounded-control px-2 text-xs text-fg-tertiary transition-colors duration-150 hover:text-fg"
            >
              {t("mods.nexus.getKey")}
              <Icon icon={ArrowUpRight} className="h-3 w-3" />
            </button>
          </div>
          <p className="text-[11px] text-fg-tertiary">{t("mods.nexus.keyLocalOnly")}</p>
        </div>
      ) : (
        <>
          {keyBar && (
            <div className="flex flex-wrap items-center gap-2 rounded-surface border border-line bg-surface px-3 py-2.5">
              <span className="text-xs text-fg-tertiary">
                {keyStatus?.key_hint
                  ? t("mods.nexus.keyHint", { hint: keyStatus.key_hint })
                  : t("mods.nexus.keyMissingHint")}
                {keyStatus?.user_name ? ` · ${keyStatus.user_name}` : ""}
              </span>
              <div className="ml-auto flex items-center gap-2">
                <input
                  type="password"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSaveKey();
                  }}
                  placeholder={t("mods.nexus.keyReplace")}
                  aria-label={t("mods.nexus.keyReplace")}
                  className={cn(fieldClass, "w-52 font-mono")}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  disabled={!keyDraft.trim() || savingKey}
                  onClick={() => void handleSaveKey()}
                  className={primarySmall}
                >
                  {t("mods.nexus.save")}
                </button>
                <button
                  type="button"
                  onClick={() => void handleClearKey()}
                  className="inline-flex h-9 items-center rounded-control px-2.5 text-xs text-fg-tertiary transition-colors duration-150 hover:bg-danger-soft hover:text-danger"
                >
                  {t("mods.nexus.clear")}
                </button>
              </div>
            </div>
          )}

          {visible.length === 0 ? (
            <p className="rounded-surface border border-dashed border-line py-12 text-center text-xs text-fg-tertiary">
              {t("mods.nexus.empty")}
            </p>
          ) : (
            <div
              className="grid gap-4"
              style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 240px), 1fr))" }}
            >
              {visible.map((mod) => (
                <ModCard key={mod.mod_id} mod={mod} onOpen={() => void openLink(mod.page_url)} />
              ))}
            </div>
          )}

          <footer className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-tertiary">
            <span className="truncate">
              {catalog?.fetched_at ? t("mods.nexus.cachedAgo", { time: ago(catalog.fetched_at) }) : ""}
              {catalog ? ` · ${t("mods.nexus.requestsToday", { count: catalog.requests_today })}` : ""}
            </span>
            <button
              type="button"
              onClick={() => void openLink(catalog?.game_url ?? "https://www.nexusmods.com/escapethebackrooms")}
              className="inline-flex items-center gap-1 rounded-control px-1 text-[11px] text-fg-tertiary transition-colors duration-150 hover:text-fg"
            >
              {t("mods.nexus.openSite")}
              <Icon icon={ArrowUpRight} className="h-3 w-3" />
            </button>
          </footer>
        </>
      )}
    </section>
  );
}
