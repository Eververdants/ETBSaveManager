import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { HeartPulse, Plus, Search, User, X } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useModalPresence } from "@/hooks/useModalPresence";
import { RADIUS } from "@/styles/radius";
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

export interface PlayerLoadoutSheetProps {
  visible: boolean;
  onClose: () => void;
  players: PlayerDraft[];
  onChange: (players: PlayerDraft[]) => void;
}

const SLOT_LABEL_KEYS = ["mainHand", "offHand1", "offHand2"] as const;

/** Row-major 4×3 grid matching the game's original inventory: col 1 is main/off hand stacked. */
export const LOADOUT_GRID_ORDER: readonly number[] = [0, 3, 4, 5, 1, 6, 7, 8, 2, 9, 10, 11];
const GRID_COLS = 4;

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

export function PlayerLoadoutSheet({ visible, onClose, players, onChange }: PlayerLoadoutSheetProps) {
  const { t } = useI18n();
  const { mounted, open, rootRef } = useModalPresence(visible);
  const panelRef = useRef<HTMLDivElement>(null);
  const slotButtonRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const slotIconRefs = useRef<Record<number, HTMLSpanElement | null>>({});

  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeSlot, setActiveSlot] = useState(0);
  const [steamInput, setSteamInput] = useState("");
  const [steamError, setSteamError] = useState<PlayerDraftError | null>(null);
  const [itemQuery, setItemQuery] = useState("");
  const [flights, setFlights] = useState<FlightMeta[]>([]);
  const idSeqRef = useRef(0);

  // Imperative spring state for fly-to-slot ghosts and slot landing pops.
  const flightStatesRef = useRef<Map<number, FlightState>>(new Map());
  const flightElsRef = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const popSpringsRef = useRef<Map<number, SpringValue>>(new Map());
  const animRafRef = useRef<number | null>(null);
  const animLastTimeRef = useRef(0);

  const effectiveActiveId = activeId && players.some((p) => p.id === activeId) ? activeId : (players[0]?.id ?? null);
  const activePlayer = players.find((p) => p.id === effectiveActiveId) ?? null;

  useEffect(() => {
    if (!open) return;
    setSteamError(null);
    const timer = window.setTimeout(() => panelRef.current?.focus({ preventScroll: true }), 30);
    return () => window.clearTimeout(timer);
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

      // Slot icon landing springs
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

      // Measure source icon rect and destination slot icon rect after current commit.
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
      const imageFile = getItemImageFile(name);
      const src = imageFile ? `/icons/ETB_UI/${imageFile}` : "";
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

  if (!mounted) return null;

  const handleAdd = () => {
    idSeqRef.current += 1;
    const localId = `studio-p-${Date.now().toString(36)}-${idSeqRef.current}`;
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

  return createPortal(
    <>
      <div
        ref={rootRef}
        data-state={open ? "open" : "closed"}
        className="modal-overlay fixed inset-0 z-[300] flex items-center justify-center bg-overlay/45 p-6 backdrop-blur-xs"
        onMouseDown={(e) => {
          if (open && e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={t("createStudio.players.title")}
          tabIndex={-1}
          className="modal-sheet flex flex-col overflow-hidden text-fg outline-none select-none"
          style={{
            width: "min(1080px, calc(100vw - 48px))",
            height: "min(668px, calc(100vh - 52px))",
            borderRadius: RADIUS.sheet,
            backgroundColor: "var(--bg-elevated)",
            boxShadow: "0 32px 80px -20px rgba(0, 0, 0, 0.34), 0 8px 24px -8px rgba(0, 0, 0, 0.14)",
          }}
        >
          {/* Header */}
          <header className="flex h-16 shrink-0 items-center justify-between gap-4 px-6">
            <h3 className="text-lg font-semibold tracking-[-0.01em] text-fg">{t("createStudio.players.title")}</h3>
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-control bg-primary px-5 text-xs font-semibold text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary-hover active:scale-95"
            >
              {t("createStudio.done.dismiss")}
            </button>
          </header>

          {/* Horizontal player strip — saves a whole vertical sidebar */}
          <div className="flex shrink-0 items-center gap-4 px-6 pb-4">
            {players.length > 0 ? (
              <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-1">
                {players.map((p, index) => {
                  const active = p.id === effectiveActiveId;
                  const filled = p.inventory.reduce((n, item) => n + (item ? 1 : 0), 0);
                  return (
                    <div
                      key={p.id}
                      className={cn(
                        "flex h-10 shrink-0 items-center gap-2 rounded-control pl-3 pr-2 text-xs font-medium transition-[background-color,color,box-shadow] duration-150",
                        active
                          ? "bg-primary text-white shadow-[0_2px_8px_rgba(0,0,0,0.16)]"
                          : "bg-fg/[0.06] text-fg hover:bg-fg/[0.1]",
                      )}
                    >
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setActiveId(p.id);
                          const firstEmpty = p.inventory.findIndex((item) => !item);
                          setActiveSlot(firstEmpty >= 0 ? firstEmpty : 0);
                        }}
                        className="flex items-center gap-2 outline-none"
                      >
                        <span className="max-w-40 truncate">
                          {t("common.playerNameDisplay", { id: index + 1 })}
                          {p.isOfflinePlayer ? ` · ${t("createStudio.players.offlineTag")}` : ""}
                        </span>
                        {filled > 0 && (
                          <span className={cn("text-xs tabular-nums", active ? "text-white/80" : "text-fg-tertiary")}>
                            {filled}/12
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onChange(removePlayerDraft(players, p.id))}
                        aria-label={t("createStudio.players.remove")}
                        title={t("createStudio.players.remove")}
                        className={cn(
                          "flex h-6 w-6 items-center justify-center outline-none transition-colors",
                          active ? "text-white/80 hover:text-white" : "text-fg-tertiary hover:text-danger",
                        )}
                      >
                        <Icon icon={X} className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <span className="flex-1 text-xs text-fg-tertiary">{t("createStudio.players.empty")}</span>
            )}

            <div className="relative w-64 shrink-0">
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
                  className="h-10 min-w-0 flex-1 rounded-control bg-fg/[0.05] px-3 text-xs text-fg outline-none transition-[background-color,box-shadow] duration-150 focus:bg-surface focus:ring-2 focus:ring-primary/25 placeholder:text-fg-tertiary"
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
                  className="absolute top-full right-0 z-30 mt-2 rounded-control bg-danger-soft px-3 py-2 text-xs text-danger shadow-lg"
                >
                  {errorText}
                </div>
              )}
            </div>
          </div>

          {/* Two aligned landscape work zones */}
          {activePlayer ? (
            <div className="flex min-h-0 flex-1 items-stretch gap-6 px-6 pb-6">
              {/* Left: 4×3 original inventory board */}
              <section aria-label={t("createStudio.players.label")} className="flex w-[516px] shrink-0 flex-col">
                <div className="mb-3 flex h-9 items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Icon icon={HeartPulse} className="h-4 w-4 text-primary" />
                    <span className="text-xs font-medium text-fg-secondary">{t("createStudio.players.sanity")}</span>
                    <div className="relative ml-1 flex h-6 w-28 items-center">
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
                        className="relative z-10 h-6 w-full cursor-pointer appearance-none bg-transparent outline-none [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-4"
                      />
                    </div>
                    <span className="w-8 text-right text-sm font-semibold text-fg tabular-nums">
                      {activePlayer.sanity}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={activeFilledCount === 0}
                    onClick={() => onChange(clearPlayerInventory(players, activePlayer.id))}
                    className="h-8 rounded-control px-2 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg disabled:opacity-40"
                  >
                    {t("createStudio.players.clearAll")}
                  </button>
                </div>

                {/* 4 columns × 3 rows — col 1 is main/off1/off2, remaining 3×3 are bag 1..9 */}
                <div className="grid grid-cols-4 gap-3">
                  {LOADOUT_GRID_ORDER.map((invIndex) => {
                    const item = activePlayer.inventory[invIndex];
                    const image = item ? getItemImageFile(item) : null;
                    const isHand = invIndex < 3;
                    const slotLabel = isHand ? t(`createArchive.${SLOT_LABEL_KEYS[invIndex]}`) : String(invIndex - 2);
                    const active = invIndex === activeSlot;
                    return (
                      <div key={invIndex} className="group relative">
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
                            "flex h-28 w-full flex-col items-center justify-between rounded-group p-2 text-center outline-none focus:outline-none",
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
                              "w-full px-1 text-left text-xs leading-4",
                              isHand ? "font-semibold text-fg-secondary" : "text-fg-tertiary",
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
                            {item && image ? (
                              <img
                                src={`/icons/ETB_UI/${image}`}
                                alt=""
                                draggable={false}
                                onError={(e) => {
                                  e.currentTarget.style.visibility = "hidden";
                                }}
                                className="h-12 w-12 object-contain drop-shadow-sm"
                              />
                            ) : (
                              <Icon icon={Plus} className="h-5 w-5 text-fg-tertiary/35" />
                            )}
                          </span>
                          <span className="w-full truncate text-xs leading-4 font-medium text-fg">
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

                {/* Selected slot inspector — stretches to align bottom with catalog */}
                <div className="mt-3 flex min-h-0 flex-1 items-center justify-between gap-4 rounded-group bg-fg/[0.04] px-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-control bg-elevated text-fg-tertiary shadow-sm">
                      {activeItem && getItemImageFile(activeItem) ? (
                        <img
                          src={`/icons/ETB_UI/${getItemImageFile(activeItem)}`}
                          alt=""
                          className="h-9 w-9 object-contain"
                        />
                      ) : (
                        <Plus className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-fg-tertiary">{activeSlotLabel}</p>
                      <p className="mt-1 truncate text-sm font-semibold text-fg">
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

              {/* Right: item library — 4 columns aligned with board */}
              <section aria-label={t("createStudio.players.catalog")} className="flex min-w-0 flex-1 flex-col">
                <div className="mb-3 flex h-9 shrink-0 items-center justify-between gap-3">
                  <h4 className="text-sm font-semibold text-fg">{t("createStudio.players.catalog")}</h4>
                  <div className="flex h-9 w-48 items-center gap-2 rounded-control bg-fg/[0.05] pr-1 pl-3 transition-[background-color,box-shadow] duration-200 focus-within:w-56 focus-within:bg-surface focus-within:ring-2 focus-within:ring-primary/20">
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

                <div className="search-scrollbar min-h-0 flex-1 overflow-y-auto pr-1">
                  {filteredItems.length === 0 ? (
                    <div className="flex h-full items-center justify-center text-sm text-fg-tertiary">
                      {t("inventory.searchEmpty")}
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-3 pt-1">
                      {filteredItems.map((name) => (
                        <ItemLibraryTile
                          key={name}
                          name={name}
                          label={itemLabel(name, t)}
                          iconSrc={getItemImageFile(name) ? `/icons/ETB_UI/${getItemImageFile(name)}` : null}
                          active={activePlayer.inventory[activeSlot] === name}
                          onPick={pickItem}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-fg-tertiary">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-fg/[0.04]">
                <Icon icon={User} className="h-7 w-7" />
              </span>
              <p className="text-sm">{t("createStudio.players.emptyPlayers")}</p>
            </div>
          )}
        </div>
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
    </>,
    document.body,
  );
}
