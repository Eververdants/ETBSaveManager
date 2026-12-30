import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { HeartPulse, Plus, Search, User, Users, X } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import Icon from "@/components/ui/Icon";
import { ITEM_ID_BY_NAME } from "@/utils/itemIdMap";
import { getItemImageFile } from "@/utils/itemImage";
import {
  addPlayerDraft,
  clearPlayerInventory,
  removePlayerDraft,
  updatePlayerInventory,
  updatePlayerSanity,
  type PlayerDraft,
  type PlayerDraftError,
} from "@/domain/archive/creation";
import { cn } from "@/lib/utils";
import { advanceSpring, createSpring, isSpringSettled, setSpringTarget, type SpringValue } from "@/utils/springMotion";
import { ItemLibraryTile } from "./ItemLibraryTile";

export interface LoadoutBoardProps {
  players: PlayerDraft[];
  onChange: (players: PlayerDraft[]) => void;
  className?: string;
}

const SLOT_LABEL_KEYS = ["mainHand", "offHand1", "offHand2"] as const;

/** Row-major 4×3 grid matching the game's original inventory: col 1 is main/off hand stacked. */
export const LOADOUT_GRID_ORDER: readonly number[] = [0, 3, 4, 5, 1, 6, 7, 8, 2, 9, 10, 11];
const GRID_COLS = 4;

/** Modal body height (584 − header 64 − bottom pad 24) and embedded edit height share one value. */
export const LOADOUT_BOARD_HEIGHT = 496;

interface FlightMeta {
  id: number;
  src: string;
  fromX: number;
  fromY: number;
}

interface FlightState {
  id: number;
  targetSlot: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: SpringValue;
  popped: boolean;
  landed: boolean;
}

function itemLabel(name: string, t: (key: string, fallback?: string) => string): string {
  return t(`inventory.items.${name}`, name);
}

function itemIconSrc(name: string | null): string | null {
  const file = getItemImageFile(name);
  return file ? `/icons/ETB_UI/${file}` : null;
}

/**
 * Shared three-column loadout workbench used by both the archive-creation modal
 * and the edit-archive players tab:
 *   1. Players column (add / switch / remove)
 *   2. Original 4×3 game inventory (col 1 = main hand → off-hand 1 → off-hand 2)
 *   3. Item library with damped-spring press + fly-to-slot landing animation
 */
export function LoadoutBoard({ players, onChange, className }: LoadoutBoardProps) {
  const { t } = useI18n();
  const slotButtonRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const slotIconRefs = useRef<Record<number, HTMLSpanElement | null>>({});

  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeSlot, setActiveSlot] = useState(0);
  const [steamInput, setSteamInput] = useState("");
  const [steamError, setSteamError] = useState<PlayerDraftError | null>(null);
  const [itemQuery, setItemQuery] = useState("");
  const [flights, setFlights] = useState<FlightMeta[]>([]);

  const idSeqRef = useRef(0);
  const prevActiveIdRef = useRef<string | null>(null);
  const flightStatesRef = useRef<Map<number, FlightState>>(new Map());
  const flightElsRef = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const popSpringsRef = useRef<Map<number, SpringValue>>(new Map());
  const animRafRef = useRef<number | null>(null);
  const animLastTimeRef = useRef(0);

  const effectiveActiveId = activeId && players.some((p) => p.id === activeId) ? activeId : (players[0]?.id ?? null);
  const activePlayer = players.find((p) => p.id === effectiveActiveId) ?? null;

  useEffect(() => {
    if (!effectiveActiveId) {
      prevActiveIdRef.current = null;
      return;
    }
    if (prevActiveIdRef.current !== effectiveActiveId) {
      prevActiveIdRef.current = effectiveActiveId;
      setActiveId(effectiveActiveId);
      const player = players.find((p) => p.id === effectiveActiveId);
      const firstEmpty = player ? player.inventory.findIndex((item) => !item) : -1;
      setActiveSlot(firstEmpty >= 0 ? firstEmpty : 0);
    }
  }, [effectiveActiveId, players]);

  const itemNames = useMemo(() => Object.keys(ITEM_ID_BY_NAME), []);
  const filteredItems = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    if (!q) return itemNames;
    return itemNames.filter((name) => name.toLowerCase().includes(q) || itemLabel(name, t).toLowerCase().includes(q));
  }, [itemNames, itemQuery, t]);

  const stopAnimLoop = useCallback(() => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
    animLastTimeRef.current = 0;
  }, []);

  useEffect(() => stopAnimLoop, [stopAnimLoop]);

  const startAnimLoop = useCallback(() => {
    if (animRafRef.current !== null) return;
    const tick = (now: number) => {
      const dt = animLastTimeRef.current > 0 ? (now - animLastTimeRef.current) / 1000 : 1 / 60;
      animLastTimeRef.current = now;

      const doneFlightIds: number[] = [];
      for (const f of flightStatesRef.current.values()) {
        advanceSpring(f.progress, dt);
        const v = f.progress.value;
        if (!f.popped && v >= 0.82) {
          f.popped = true;
          const popSpring = createSpring(1.3, { response: 0.3, dampingFraction: 0.55 });
          setSpringTarget(popSpring, 1);
          popSpringsRef.current.set(f.targetSlot, popSpring);
        }
        if (v >= 0.96 || isSpringSettled(f.progress, 0.006)) {
          f.landed = true;
          doneFlightIds.push(f.id);
          continue;
        }
        const el = flightElsRef.current.get(f.id);
        if (el) {
          const clamped = Math.max(0, Math.min(1, v));
          const x = f.fromX + (f.toX - f.fromX) * v;
          const y = f.fromY + (f.toY - f.fromY) * v - Math.sin(clamped * Math.PI) * 56;
          const scale = 1.18 - 0.2 * clamped;
          const opacity = v < 0.8 ? 1 : Math.max(0, (0.98 - v) / 0.18);
          el.style.transform = `translate3d(${(x - 24).toFixed(1)}px, ${(y - 24).toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
          el.style.opacity = opacity.toFixed(3);
        }
      }
      for (const id of doneFlightIds) {
        flightStatesRef.current.delete(id);
        flightElsRef.current.delete(id);
      }
      if (doneFlightIds.length > 0) {
        const ids = new Set(doneFlightIds);
        setFlights((prev) => prev.filter((m) => !ids.has(m.id)));
      }

      for (const [slotIndex, spring] of popSpringsRef.current.entries()) {
        advanceSpring(spring, dt);
        const el = slotIconRefs.current[slotIndex];
        if (el) {
          el.style.transform = `scale(${spring.value.toFixed(4)})`;
          el.style.willChange = "transform";
        }
        if (isSpringSettled(spring, 0.001)) {
          if (el) {
            el.style.transform = "";
            el.style.willChange = "auto";
          }
          popSpringsRef.current.delete(slotIndex);
        }
      }

      if (flightStatesRef.current.size > 0 || popSpringsRef.current.size > 0) {
        animRafRef.current = requestAnimationFrame(tick);
      } else {
        animRafRef.current = null;
        animLastTimeRef.current = 0;
      }
    };
    animRafRef.current = requestAnimationFrame(tick);
  }, []);

  const pickItem = useCallback(
    (name: string, tileEl: HTMLButtonElement) => {
      if (!activePlayer) return;
      const targetSlot = activeSlot;
      onChange(updatePlayerInventory(players, activePlayer.id, targetSlot, name));

      const sourceImg = tileEl.querySelector("img");
      const srcRect = (sourceImg ?? tileEl).getBoundingClientRect();
      const destBtn = slotButtonRefs.current[targetSlot];
      const destIcon = slotIconRefs.current[targetSlot];
      const dstRect = (destIcon ?? destBtn)?.getBoundingClientRect();
      if (!dstRect || dstRect.width === 0) return;

      const fromX = srcRect.left + srcRect.width / 2;
      const fromY = srcRect.top + srcRect.height / 2;
      const toX = dstRect.left + dstRect.width / 2;
      const toY = dstRect.top + dstRect.height / 2;
      const src = itemIconSrc(name);
      if (!src) return;

      idSeqRef.current += 1;
      const id = idSeqRef.current;
      const progress = createSpring(0, { response: 0.36, dampingFraction: 0.88 });
      setSpringTarget(progress, 1);
      flightStatesRef.current.set(id, {
        id,
        targetSlot,
        fromX,
        fromY,
        toX,
        toY,
        progress,
        popped: false,
        landed: false,
      });
      setFlights((prev) => [...prev, { id, src, fromX, fromY }]);
      startAnimLoop();
      setActiveSlot((targetSlot + 1) % 12);
    },
    [activePlayer, activeSlot, onChange, players, startAnimLoop],
  );

  const handleAdd = () => {
    idSeqRef.current += 1;
    const localId = `loadout-p-${Date.now().toString(36)}-${idSeqRef.current}`;
    const result = addPlayerDraft(players, steamInput, localId, t("common.localPlayerSuffix"));
    if (!result.ok) {
      setSteamError(result.error);
      return;
    }
    onChange(result.players);
    setActiveId(result.added.id);
    setActiveSlot(0);
    setSteamInput("");
    setSteamError(null);
  };

  const selectPlayer = (player: PlayerDraft) => {
    setActiveId(player.id);
    const firstEmpty = player.inventory.findIndex((item) => !item);
    setActiveSlot(firstEmpty >= 0 ? firstEmpty : 0);
  };

  const clearSlot = (index: number) => {
    if (!activePlayer) return;
    onChange(updatePlayerInventory(players, activePlayer.id, index, null));
  };

  const handleSlotKey = (event: ReactKeyboardEvent<HTMLButtonElement>, invIndex: number) => {
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      clearSlot(invIndex);
      return;
    }
    const pos = LOADOUT_GRID_ORDER.indexOf(invIndex);
    let nextPos: number;
    if (event.key === "ArrowRight" && pos % GRID_COLS < GRID_COLS - 1) nextPos = pos + 1;
    else if (event.key === "ArrowLeft" && pos % GRID_COLS > 0) nextPos = pos - 1;
    else if (event.key === "ArrowDown" && pos + GRID_COLS < 12) nextPos = pos + GRID_COLS;
    else if (event.key === "ArrowUp" && pos - GRID_COLS >= 0) nextPos = pos - GRID_COLS;
    else return;

    event.preventDefault();
    const nextInv = LOADOUT_GRID_ORDER[nextPos];
    setActiveSlot(nextInv);
    slotButtonRefs.current[nextInv]?.focus({ preventScroll: true });
  };

  const errorText = (() => {
    if (steamError === "required") return t("createStudio.players.errorRequired");
    if (steamError === "duplicate") return t("createStudio.players.errorDuplicate");
    if (steamError === "format") return t("createStudio.players.errorFormat");
    return null;
  })();

  const activeItem = activePlayer ? activePlayer.inventory[activeSlot] : null;
  const activeSlotLabel = activeSlot < 3 ? t(`createArchive.${SLOT_LABEL_KEYS[activeSlot]}`) : String(activeSlot - 2);
  const activeFilledCount = activePlayer ? activePlayer.inventory.reduce((n, item) => n + (item ? 1 : 0), 0) : 0;
  const activeIconSrc = itemIconSrc(activeItem);

  return (
    <>
      <div
        className={cn(
          "grid min-h-0 min-w-0",
          activePlayer ? "grid-cols-[184px_420px_minmax(0,1fr)]" : "grid-cols-[184px_minmax(0,1fr)]",
          "gap-5",
          className,
        )}
      >
        {/* ── Column 1: Players ─────────────────────────────────────────── */}
        <aside aria-label={t("createStudio.players.columnTitle")} className="flex min-h-0 min-w-0 flex-col">
          <div className="mb-3 flex h-9 shrink-0 items-center justify-between">
            <h4 className="text-sm font-semibold text-fg">{t("createStudio.players.columnTitle")}</h4>
            <span className="flex h-6 min-w-6 items-center justify-center rounded-pill bg-fg/[0.06] px-2 text-xs font-medium tabular-nums text-fg-secondary">
              {players.length}
            </span>
          </div>

          <div className="relative mb-3 shrink-0">
            <div className="flex items-center gap-2">
              <input
                value={steamInput}
                onChange={(e) => {
                  setSteamInput(e.target.value);
                  if (steamError) setSteamError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAdd();
                  }
                }}
                placeholder={t("createStudio.players.steamPlaceholder")}
                aria-label="Steam ID"
                className="h-10 min-w-0 flex-1 rounded-control bg-fg/[0.05] px-3 font-mono text-xs text-fg outline-none transition-[background-color,box-shadow] duration-150 focus:bg-surface focus:ring-2 focus:ring-primary/25 placeholder:font-sans placeholder:text-fg-tertiary"
              />
              <button
                type="button"
                onClick={handleAdd}
                title={t("createStudio.players.add")}
                aria-label={t("createStudio.players.add")}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-primary text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary-hover active:scale-95"
              >
                <Icon icon={Plus} className="h-4 w-4" strokeWidth={2.2} />
              </button>
            </div>
            {errorText && (
              <div
                role="alert"
                className="absolute top-full right-0 z-30 mt-2 w-56 rounded-control bg-danger-soft px-3 py-2 text-xs leading-4 text-danger shadow-[0_8px_20px_rgba(0,0,0,0.14)]"
              >
                {errorText}
              </div>
            )}
          </div>

          <div className="search-scrollbar -mr-1 min-h-0 flex-1 overflow-y-auto pr-1">
            {players.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 rounded-surface bg-fg/[0.03] p-3 text-center text-fg-tertiary">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fg/[0.04]">
                  <Icon icon={User} className="h-4 w-4" />
                </span>
                <p className="text-xs leading-4">{t("createStudio.players.emptyPlayers")}</p>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {players.map((p, index) => {
                  const active = p.id === effectiveActiveId;
                  const previewItems = p.inventory.filter((item): item is string => Boolean(item)).slice(0, 4);
                  const filled = p.inventory.reduce((n, item) => n + (item ? 1 : 0), 0);
                  return (
                    <li
                      key={p.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={active}
                      onClick={() => selectPlayer(p)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          selectPlayer(p);
                        }
                      }}
                      className={cn(
                        "group flex cursor-pointer flex-col gap-2 rounded-group p-3 outline-none select-none",
                        "transition-[background-color,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]",
                        active
                          ? "bg-primary/[0.12] shadow-[0_2px_8px_rgba(0,0,0,0.08)]"
                          : "bg-fg/[0.04] hover:bg-fg/[0.07]",
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-control transition-colors duration-150",
                            active ? "bg-primary text-white" : "bg-fg/[0.06] text-fg-secondary",
                          )}
                        >
                          <Icon icon={User} className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs leading-4 font-semibold text-fg">
                            {t("common.playerNameDisplay", { id: index + 1 })}
                          </p>
                          <p className="truncate font-mono text-[11px] leading-4 text-fg-tertiary" title={p.steamId}>
                            {p.steamId}
                            {p.isOfflinePlayer ? ` · ${t("createStudio.players.offlineTag")}` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onChange(removePlayerDraft(players, p.id));
                          }}
                          aria-label={t("createStudio.players.remove")}
                          title={t("createStudio.players.remove")}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-fg-tertiary/70 transition-colors duration-150 hover:bg-danger-soft hover:text-danger"
                        >
                          <Icon icon={X} className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex h-5 items-center justify-between gap-2 pl-1">
                        {previewItems.length > 0 ? (
                          <span className="flex items-center gap-1">
                            {previewItems.map((item, i) => {
                              const src = itemIconSrc(item);
                              return src ? (
                                <img
                                  key={`${item}-${i}`}
                                  src={src}
                                  alt=""
                                  className="h-5 w-5 object-contain"
                                  onError={(e) => {
                                    e.currentTarget.style.visibility = "hidden";
                                  }}
                                />
                              ) : null;
                            })}
                          </span>
                        ) : (
                          <span className="text-[11px] leading-4 text-fg-tertiary/80">{t("common.emptyBackpack")}</span>
                        )}
                        <span className="text-[11px] leading-4 tabular-nums text-fg-tertiary">{filled}/12</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {activePlayer ? (
          <>
            {/* ── Column 2: Game-authentic 4×3 inventory ─────────────── */}
            <section aria-label={t("createStudio.loadout.title")} className="flex min-h-0 min-w-0 flex-col">
              <div className="mb-3 flex h-9 shrink-0 items-center justify-between gap-3">
                <h4 className="shrink-0 text-sm font-semibold text-fg">{t("createStudio.loadout.title")}</h4>
                <div className="flex min-w-0 items-center gap-2">
                  <Icon icon={HeartPulse} className="h-4 w-4 shrink-0 text-primary" />
                  <span className="text-xs font-medium text-fg-secondary">{t("createStudio.players.sanity")}</span>
                  <div className="relative flex h-6 w-24 shrink-0 items-center">
                    <div className="absolute inset-x-0 h-1 overflow-hidden rounded-pill bg-fg/10">
                      <div className="h-full rounded-pill bg-primary" style={{ width: `${activePlayer.sanity}%` }} />
                    </div>
                    <span
                      aria-hidden="true"
                      style={{
                        left: `${activePlayer.sanity}%`,
                        transform: `translate(-${activePlayer.sanity}%, -50%)`,
                      }}
                      className="pointer-events-none absolute top-1/2 h-4 w-4 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.28)]"
                    />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={activePlayer.sanity}
                      onChange={(e) => onChange(updatePlayerSanity(players, activePlayer.id, Number(e.target.value)))}
                      aria-label={t("createStudio.players.sanity")}
                      className="relative z-10 h-6 w-full cursor-pointer appearance-none bg-transparent outline-none [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none"
                    />
                  </div>
                  <span
                    title={activePlayer.sanity === 0 ? t("editArchive.sanityZeroHint") : undefined}
                    className="w-8 shrink-0 text-right text-sm font-semibold text-fg tabular-nums"
                  >
                    {activePlayer.sanity}
                  </span>
                  <button
                    type="button"
                    disabled={activeFilledCount === 0}
                    onClick={() => onChange(clearPlayerInventory(players, activePlayer.id))}
                    className="ml-1 h-8 shrink-0 rounded-control px-2 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg disabled:opacity-40"
                  >
                    {t("createStudio.players.clearAll")}
                  </button>
                </div>
              </div>

              {/* 4 cols × 3 rows — col 1 stacks main hand / off-hand 1 / off-hand 2 */}
              <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-3 gap-3">
                {LOADOUT_GRID_ORDER.map((invIndex) => {
                  const item = activePlayer.inventory[invIndex] ?? null;
                  const src = itemIconSrc(item);
                  const isHand = invIndex < 3;
                  const slotLabel = isHand ? t(`createArchive.${SLOT_LABEL_KEYS[invIndex]}`) : String(invIndex - 2);
                  const active = invIndex === activeSlot;
                  return (
                    <div key={invIndex} className="group relative min-h-0 min-w-0">
                      <button
                        ref={(node) => {
                          slotButtonRefs.current[invIndex] = node;
                        }}
                        type="button"
                        data-slot-index={invIndex}
                        aria-pressed={active}
                        aria-label={item ? `${slotLabel}: ${itemLabel(item, t)}` : slotLabel}
                        title={item ? itemLabel(item, t) : slotLabel}
                        onClick={() => setActiveSlot(invIndex)}
                        onKeyDown={(e) => handleSlotKey(e, invIndex)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          clearSlot(invIndex);
                        }}
                        className={cn(
                          "flex h-full w-full flex-col items-center justify-between rounded-group p-2 text-center outline-none focus:outline-none",
                          "transition-[background-color,box-shadow] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]",
                          active
                            ? "bg-primary/10 ring-2 ring-primary"
                            : isHand
                              ? item
                                ? "bg-primary/[0.07] hover:bg-primary/10"
                                : "bg-fg/[0.06] hover:bg-fg/[0.09]"
                              : item
                                ? "bg-primary/[0.05] hover:bg-primary/10"
                                : "bg-fg/[0.035] hover:bg-fg/[0.07]",
                        )}
                      >
                        <span
                          className={cn(
                            "w-full px-1 text-left leading-4",
                            isHand ? "text-xs font-semibold text-fg-secondary" : "text-xs text-fg-tertiary",
                          )}
                        >
                          {slotLabel}
                        </span>
                        <span
                          ref={(node) => {
                            slotIconRefs.current[invIndex] = node;
                          }}
                          className="flex h-12 w-12 items-center justify-center"
                        >
                          {item && src ? (
                            <img
                              src={src}
                              alt=""
                              draggable={false}
                              onError={(e) => {
                                e.currentTarget.style.visibility = "hidden";
                              }}
                              className="h-12 w-12 object-contain drop-shadow-sm"
                            />
                          ) : (
                            <Icon icon={Plus} className="h-4 w-4 text-fg-tertiary/35" />
                          )}
                        </span>
                        <span className="h-4 w-full truncate text-xs leading-4 font-medium text-fg">
                          {item ? itemLabel(item, t) : ""}
                        </span>
                      </button>
                      {item && (
                        <button
                          type="button"
                          aria-label={t("createStudio.players.clearSlot")}
                          title={t("createStudio.players.clearSlot")}
                          onClick={(e) => {
                            e.stopPropagation();
                            clearSlot(invIndex);
                          }}
                          className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-elevated/95 text-fg-secondary opacity-0 shadow-sm transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-danger"
                        >
                          <Icon icon={X} className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Selected slot detail — bottom-aligned with the catalog */}
              <div className="mt-3 flex h-16 shrink-0 items-center justify-between gap-4 rounded-group bg-fg/[0.04] px-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-control bg-elevated text-fg-tertiary shadow-sm">
                    {activeIconSrc ? (
                      <img src={activeIconSrc} alt="" className="h-9 w-9 object-contain" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs leading-4 font-medium text-fg-tertiary">{activeSlotLabel}</p>
                    <p className="mt-1 truncate text-sm leading-5 font-semibold text-fg">
                      {activeItem ? itemLabel(activeItem, t) : t("inventory.emptySlot")}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!activeItem}
                  onClick={() => clearSlot(activeSlot)}
                  className="h-8 shrink-0 rounded-control px-3 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:bg-danger-soft hover:text-danger disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  {t("inventory.removeItem")}
                </button>
              </div>
            </section>

            {/* ── Column 3: Item library ─────────────────────────────── */}
            <section aria-label={t("createStudio.players.catalog")} className="flex min-h-0 min-w-0 flex-col">
              <div className="mb-3 flex h-9 shrink-0 items-center justify-between gap-3">
                <h4 className="shrink-0 text-sm font-semibold text-fg">{t("createStudio.players.catalog")}</h4>
                <div className="flex h-9 w-40 items-center gap-2 rounded-control bg-fg/[0.05] pr-1 pl-3 transition-[width,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] focus-within:w-52 focus-within:bg-surface focus-within:ring-2 focus-within:ring-primary/20">
                  <Icon icon={Search} className="h-4 w-4 text-fg-tertiary" />
                  <input
                    value={itemQuery}
                    onChange={(e) => setItemQuery(e.target.value)}
                    placeholder={t("inventory.searchPlaceholder")}
                    aria-label={t("inventory.searchPlaceholder")}
                    className="min-w-0 flex-1 bg-transparent text-xs text-fg outline-none placeholder:text-fg-tertiary"
                  />
                  {itemQuery && (
                    <button
                      type="button"
                      onClick={() => setItemQuery("")}
                      aria-label={t("inventory.clearSearch")}
                      title={t("inventory.clearSearch")}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-tertiary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
                    >
                      <Icon icon={X} className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="search-scrollbar -mr-1 min-h-0 flex-1 overflow-y-auto pr-1">
                {filteredItems.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-fg-tertiary">
                    {t("inventory.searchEmpty")}
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-2 pt-1 pb-1">
                    {filteredItems.map((name) => (
                      <ItemLibraryTile
                        key={name}
                        name={name}
                        label={itemLabel(name, t)}
                        iconSrc={itemIconSrc(name)}
                        active={activePlayer.inventory[activeSlot] === name}
                        onPick={pickItem}
                      />
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        ) : (
          <div className="flex min-h-0 min-w-0 items-center justify-center rounded-surface bg-fg/[0.03]">
            <div className="flex flex-col items-center gap-3 text-center text-fg-tertiary">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-fg/[0.04]">
                <Icon icon={Users} className="h-5 w-5" />
              </span>
              <p className="text-sm">{t("createStudio.players.emptyPlayers")}</p>
            </div>
          </div>
        )}
      </div>

      {/* Flying item ghosts — pointer-events-none layer above modal */}
      <div className="pointer-events-none fixed inset-0 z-[500]">
        {flights.map((f) => (
          <div
            key={f.id}
            data-fly-ghost={f.id}
            ref={(node) => {
              flightElsRef.current.set(f.id, node);
            }}
            style={{
              transform: `translate3d(${f.fromX - 24}px, ${f.fromY - 24}px, 0) scale(1.18)`,
            }}
            className="fixed top-0 left-0 flex h-12 w-12 items-center justify-center"
          >
            <img
              src={f.src}
              alt=""
              draggable={false}
              className="h-12 w-12 object-contain drop-shadow-[0_10px_20px_rgba(0,0,0,0.4)]"
            />
          </div>
        ))}
      </div>
    </>
  );
}

export default LoadoutBoard;
