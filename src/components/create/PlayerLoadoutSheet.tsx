import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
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

export interface PlayerLoadoutSheetProps {
  visible: boolean;
  onClose: () => void;
  players: PlayerDraft[];
  onChange: (players: PlayerDraft[]) => void;
}

const SLOT_LABEL_KEYS = ["mainHand", "offHand1", "offHand2"] as const;
const GRID_COLUMNS = 6;

function itemLabel(name: string, t: (key: string, fallback?: string) => string): string {
  return t(`inventory.items.${name}`, name);
}

/**
 * Apple split-view loadout sheet:
 * - Fixed modal geometry — switching players, slots or queries never resizes the frame.
 * - Left rail: generous player cards with mini backpack preview strips.
 * - Right board: 6×2 tactile slots with large 44px artwork + direct-pick 6-column item grid.
 * - Presence transitions (overlay alpha, sheet transform) are CSS-driven so mid-flight
 *   reopen / close reverses cleanly. Player data lives in parent and is never cleared
 *   on close, so exit animation keeps the full snapshot until unmount.
 */
export function PlayerLoadoutSheet({ visible, onClose, players, onChange }: PlayerLoadoutSheetProps) {
  const { t } = useI18n();
  const { mounted, open, rootRef } = useModalPresence(visible);
  const panelRef = useRef<HTMLDivElement>(null);
  const slotButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeSlot, setActiveSlot] = useState(0);
  const [steamInput, setSteamInput] = useState("");
  const [steamError, setSteamError] = useState<PlayerDraftError | null>(null);
  const [itemQuery, setItemQuery] = useState("");
  const idSeqRef = useRef(0);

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

  const selectPlayer = (player: PlayerDraft) => {
    setActiveId(player.id);
    const firstEmpty = player.inventory.findIndex((item) => !item);
    setActiveSlot(firstEmpty >= 0 ? firstEmpty : 0);
  };

  const clearSlot = (index: number) => {
    if (!activePlayer) return;
    onChange(updatePlayerInventory(players, activePlayer.id, index, null));
  };

  const pickItem = (name: string) => {
    if (!activePlayer) return;
    onChange(updatePlayerInventory(players, activePlayer.id, activeSlot, name));
    setActiveSlot((activeSlot + 1) % 12);
  };

  const handleSlotKey = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      clearSlot(index);
      return;
    }
    const deltas: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: GRID_COLUMNS,
      ArrowUp: -GRID_COLUMNS,
    };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(11, index + delta));
    setActiveSlot(next);
    slotButtonRefs.current[next]?.focus({ preventScroll: true });
  };

  const errorText = (() => {
    if (steamError === "required") return t("createStudio.players.errorRequired");
    if (steamError === "duplicate") return t("createStudio.players.errorDuplicate");
    if (steamError === "format") return t("createStudio.players.errorFormat");
    return null;
  })();

  return createPortal(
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
          width: "min(1040px, calc(100vw - 48px))",
          height: "min(680px, calc(100vh - 64px))",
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
            {t("common.confirm")}
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          {/* Left player rail */}
          <aside aria-label={t("createStudio.players.label")} className="flex w-64 shrink-0 flex-col bg-fg/[0.03] p-4">
            <div className="flex flex-col gap-2">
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
                  className="h-10 min-w-0 flex-1 rounded-control bg-elevated px-3 text-sm text-fg shadow-[0_1px_2px_rgba(0,0,0,0.06)] outline-none transition-[box-shadow] duration-150 focus:ring-2 focus:ring-primary/25 placeholder:text-fg-tertiary"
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
              {errorText && <p className="text-xs leading-4 text-danger">{errorText}</p>}
            </div>

            {players.length > 0 && (
              <ul className="mt-4 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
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
                          ? "bg-elevated shadow-[0_4px_14px_rgba(0,0,0,0.08)] ring-2 ring-primary"
                          : "bg-elevated/60 hover:bg-elevated",
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(
                            "flex h-10 w-10 shrink-0 items-center justify-center rounded-control transition-colors duration-150",
                            active ? "bg-primary text-white" : "bg-fg/[0.06] text-fg-secondary",
                          )}
                        >
                          <Icon icon={User} className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm leading-5 font-semibold text-fg">
                            {t("common.playerNameDisplay", { id: index + 1 })}
                          </p>
                          <p className="truncate font-mono text-xs leading-4 text-fg-tertiary" title={p.steamId}>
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
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-tertiary/70 transition-colors duration-150 hover:bg-danger-soft hover:text-danger"
                        >
                          <Icon icon={X} className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex h-5 items-center justify-between gap-2 pl-1">
                        {previewItems.length > 0 ? (
                          <span className="flex items-center gap-1">
                            {previewItems.map((item, i) => {
                              const img = getItemImageFile(item);
                              return img ? (
                                <img
                                  key={`${item}-${i}`}
                                  src={`/icons/ETB_UI/${img}`}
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
                          <span className="text-xs leading-4 text-fg-tertiary/80">{t("common.emptyBackpack")}</span>
                        )}
                        <span className="text-xs leading-4 text-fg-tertiary tabular-nums">{filled}/12</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          {/* Right workspace */}
          {activePlayer ? (
            <div className="flex min-w-0 flex-1 flex-col gap-5 px-6 py-5">
              {/* Band 1: sanity + loadout board */}
              <section aria-label={t("createStudio.players.label")} className="shrink-0">
                <div className="mb-3 flex h-8 items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <Icon icon={HeartPulse} className="h-4 w-4 text-primary" />
                    <span className="text-xs font-medium text-fg-secondary">{t("createStudio.players.sanity")}</span>
                    <div className="relative ml-1 flex h-6 w-36 items-center">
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

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!activePlayer.inventory[activeSlot]}
                      onClick={() => clearSlot(activeSlot)}
                      className="h-8 rounded-control px-3 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg disabled:opacity-40"
                    >
                      {t("createStudio.players.clearSlot")}
                    </button>
                    <button
                      type="button"
                      disabled={activePlayer.inventory.every((item) => !item)}
                      onClick={() => onChange(clearPlayerInventory(players, activePlayer.id))}
                      className="h-8 rounded-control px-3 text-xs font-medium text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg disabled:opacity-40"
                    >
                      {t("createStudio.players.clearAll")}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-6 gap-3">
                  {activePlayer.inventory.map((item, index) => {
                    const image = item ? getItemImageFile(item) : null;
                    const slotLabel = index < 3 ? t(`createArchive.${SLOT_LABEL_KEYS[index]}`) : String(index - 2);
                    const active = index === activeSlot;
                    return (
                      <div key={index} className="group relative">
                        <button
                          ref={(node) => {
                            slotButtonRefs.current[index] = node;
                          }}
                          type="button"
                          aria-pressed={active}
                          aria-label={item ? `${slotLabel}: ${itemLabel(item, t)}` : slotLabel}
                          onClick={() => setActiveSlot(index)}
                          onKeyDown={(e) => handleSlotKey(e, index)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            clearSlot(index);
                          }}
                          className={cn(
                            "flex h-28 w-full flex-col items-center justify-between rounded-group p-2 text-center outline-none focus:outline-none",
                            "transition-[background-color,box-shadow,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.97]",
                            active
                              ? "bg-primary/10 ring-2 ring-primary"
                              : item
                                ? "bg-primary/[0.06] hover:bg-primary/10"
                                : "bg-fg/[0.04] hover:bg-fg/[0.08]",
                          )}
                        >
                          <span className="w-full px-1 text-left text-[11px] leading-4 text-fg-tertiary">
                            {slotLabel}
                          </span>
                          <span className="flex h-11 w-11 items-center justify-center">
                            {item && image ? (
                              <img
                                key={item}
                                src={`/icons/ETB_UI/${image}`}
                                alt=""
                                draggable={false}
                                onError={(e) => {
                                  e.currentTarget.style.visibility = "hidden";
                                }}
                                className="h-11 w-11 object-contain drop-shadow-sm animate-[iconPop_0.3s_cubic-bezier(0.2,1.35,0.4,1)]"
                              />
                            ) : (
                              <Icon icon={Plus} className="h-5 w-5 text-fg-tertiary/40" />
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
                              clearSlot(index);
                            }}
                            className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-elevated/90 text-fg-secondary opacity-0 shadow-sm transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-danger"
                          >
                            <Icon icon={X} className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Band 2: item library aligned to the same 6-column grid */}
              <section aria-label={t("createStudio.players.catalog")} className="flex min-h-0 flex-1 flex-col">
                <div className="mb-3 flex h-9 shrink-0 items-center justify-between gap-4">
                  <h4 className="text-sm font-semibold text-fg">{t("createStudio.players.catalog")}</h4>
                  <div className="flex h-9 w-60 items-center gap-2 rounded-control bg-fg/[0.05] pr-1 pl-3 transition-[background-color,box-shadow] duration-200 focus-within:bg-surface focus-within:ring-2 focus-within:ring-primary/20">
                    <Icon icon={Search} className="h-4 w-4 text-fg-tertiary" />
                    <input
                      value={itemQuery}
                      onChange={(e) => setItemQuery(e.target.value)}
                      placeholder={t("inventory.searchPlaceholder")}
                      aria-label={t("inventory.searchPlaceholder")}
                      className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-tertiary"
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
                    <div className="grid grid-cols-4 gap-3 min-[860px]:grid-cols-6">
                      {filteredItems.map((name) => {
                        const image = getItemImageFile(name);
                        const isCurrent = activePlayer.inventory[activeSlot] === name;
                        return (
                          <button
                            key={name}
                            type="button"
                            title={itemLabel(name, t)}
                            onClick={() => pickItem(name)}
                            className={cn(
                              "group flex h-24 flex-col items-center justify-center gap-1 rounded-group p-2 text-center",
                              "transition-[background-color,box-shadow,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5 active:scale-[0.96]",
                              isCurrent ? "bg-primary/12 ring-2 ring-primary" : "bg-fg/[0.04] hover:bg-fg/[0.08]",
                            )}
                          >
                            {image && (
                              <img
                                src={`/icons/ETB_UI/${image}`}
                                alt=""
                                loading="lazy"
                                draggable={false}
                                onError={(e) => {
                                  e.currentTarget.style.visibility = "hidden";
                                }}
                                className="h-11 w-11 object-contain drop-shadow-sm"
                              />
                            )}
                            <span className="w-full truncate text-xs leading-4 font-medium text-fg">
                              {itemLabel(name, t)}
                            </span>
                          </button>
                        );
                      })}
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
    </div>,
    document.body,
  );
}
