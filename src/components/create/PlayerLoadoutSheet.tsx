import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, Trash2, User, X } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import BaseModal from "@/components/ui/BaseModal";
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

function itemLabel(name: string, t: (key: string, fallback?: string) => string): string {
  return t(`inventory.items.${name}`, name);
}

export function PlayerLoadoutSheet({ visible, onClose, players, onChange }: PlayerLoadoutSheetProps) {
  const { t } = useI18n();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeSlot, setActiveSlot] = useState(0);
  const [steamInput, setSteamInput] = useState("");
  const [steamError, setSteamError] = useState<PlayerDraftError | null>(null);
  const [itemQuery, setItemQuery] = useState("");
  const idSeqRef = useRef(0);

  // Keep selection valid without clearing data during BaseModal's exit transition.
  const effectiveActiveId = activeId && players.some((p) => p.id === activeId) ? activeId : (players[0]?.id ?? null);
  const activePlayer = players.find((p) => p.id === effectiveActiveId) ?? null;

  useEffect(() => {
    if (!visible) return;
    setSteamError(null);
  }, [visible]);

  const itemNames = useMemo(() => Object.keys(ITEM_ID_BY_NAME), []);
  const filteredItems = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    if (!q) return itemNames;
    return itemNames.filter((name) => name.toLowerCase().includes(q) || itemLabel(name, t).toLowerCase().includes(q));
  }, [itemNames, itemQuery, t]);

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

  const pickItem = (name: string) => {
    if (!activePlayer) return;
    onChange(updatePlayerInventory(players, activePlayer.id, activeSlot, name));
    setActiveSlot((activeSlot + 1) % 12);
  };

  const errorText = (() => {
    if (steamError === "required") return t("createStudio.players.errorRequired");
    if (steamError === "duplicate") return t("createStudio.players.errorDuplicate");
    if (steamError === "format") return t("createStudio.players.errorFormat");
    return null;
  })();

  return (
    <BaseModal visible={visible} onClose={onClose} title={t("createStudio.players.title")} maxWidth="880px">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[208px_minmax(0,1fr)]">
        {/* Player source list + inline add */}
        <div className="flex flex-col gap-3">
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
                className="h-9 min-w-0 flex-1 rounded-control bg-fg/[0.05] px-3 text-xs text-fg outline-none transition-[background-color,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] focus:bg-elevated focus:ring-2 focus:ring-primary/20 placeholder:text-fg-tertiary"
              />
              <button
                type="button"
                onClick={handleAdd}
                title={t("createStudio.players.add")}
                aria-label={t("createStudio.players.add")}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-primary text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary-hover active:scale-95"
              >
                <Icon icon={Plus} className="h-4 w-4" strokeWidth={2.2} />
              </button>
            </div>
            {errorText && <p className="text-[11px] leading-4 text-danger">{errorText}</p>}
          </div>

          <div className="rounded-surface bg-fg/[0.03] p-2">
            {players.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-fg-tertiary">{t("createStudio.players.emptyPlayers")}</p>
            ) : (
              <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto">
                {players.map((p) => {
                  const active = p.id === effectiveActiveId;
                  const filled = p.inventory.reduce((n, item) => n + (item ? 1 : 0), 0);
                  return (
                    <li
                      key={p.id}
                      className={cn(
                        "group flex h-12 items-center gap-2 rounded-control px-2 transition-colors duration-150",
                        active ? "bg-primary/12" : "hover:bg-fg/[0.05]",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveId(p.id);
                          setActiveSlot(0);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-control text-left outline-none"
                      >
                        <span
                          className={cn(
                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-control",
                            active ? "bg-primary text-white" : "bg-fg/[0.06] text-fg-secondary",
                          )}
                        >
                          <Icon icon={User} className="h-3.5 w-3.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium text-fg">
                            {p.isOfflinePlayer ? `${p.steamId} · ${t("createStudio.players.offlineTag")}` : p.steamId}
                          </span>
                          <span className="block truncate text-[10px] text-fg-tertiary tabular-nums">{filled}/12</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChange(removePlayerDraft(players, p.id))}
                        aria-label={t("createStudio.players.remove")}
                        title={t("createStudio.players.remove")}
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-tertiary transition-all duration-150 hover:bg-danger-soft hover:text-danger",
                          active ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                        )}
                      >
                        <Icon icon={X} className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Loadout + direct-pick item palette (no nested modal) */}
        {activePlayer ? (
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="max-w-44 truncate text-xs font-semibold text-fg" title={activePlayer.steamId}>
                {activePlayer.username || activePlayer.steamId}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-fg-secondary">{t("createStudio.players.sanity")}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={activePlayer.sanity}
                  onChange={(e) => onChange(updatePlayerSanity(players, activePlayer.id, Number(e.target.value)))}
                  aria-label={t("createStudio.players.sanity")}
                  className="h-1 w-24 accent-primary"
                />
                <span className="w-8 text-right text-xs font-semibold text-fg tabular-nums">{activePlayer.sanity}</span>
                <button
                  type="button"
                  disabled={activePlayer.inventory.every((item) => !item)}
                  onClick={() => onChange(clearPlayerInventory(players, activePlayer.id))}
                  title={t("createStudio.players.clearAll")}
                  aria-label={t("createStudio.players.clearAll")}
                  className="flex h-8 w-8 items-center justify-center rounded-control text-fg-secondary transition-colors duration-150 hover:bg-danger-soft hover:text-danger disabled:opacity-40"
                >
                  <Icon icon={Trash2} className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 min-[560px]:grid-cols-[minmax(0,1fr)_240px]">
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-4 gap-2">
                  {activePlayer.inventory.map((item, index) => {
                    const image = item ? getItemImageFile(item) : null;
                    const slotLabel = index < 3 ? t(`createArchive.${SLOT_LABEL_KEYS[index]}`) : String(index - 2);
                    const active = index === activeSlot;
                    return (
                      <button
                        key={index}
                        type="button"
                        aria-pressed={active}
                        aria-label={item ? `${slotLabel}: ${itemLabel(item, t)}` : slotLabel}
                        title={item ? itemLabel(item, t) : t("inventory.emptySlot")}
                        onClick={() => setActiveSlot(index)}
                        onKeyDown={(e) => {
                          if (e.key === "Delete" || e.key === "Backspace") {
                            e.preventDefault();
                            clearSlot(index);
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          clearSlot(index);
                        }}
                        className={cn(
                          "flex h-24 flex-col items-center justify-between rounded-control p-2 text-center",
                          "transition-[background-color,box-shadow,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.97]",
                          active
                            ? "bg-primary/10 ring-2 ring-primary"
                            : item
                              ? "bg-primary/[0.06] hover:bg-primary/10"
                              : "bg-fg/[0.04] hover:bg-fg/[0.08]",
                        )}
                      >
                        <span className="w-full truncate text-[10px] leading-3 text-fg-tertiary">{slotLabel}</span>
                        {item && image ? (
                          <img
                            src={`/icons/ETB_UI/${image}`}
                            alt=""
                            className="h-8 w-8 object-contain"
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                        ) : (
                          <span className="flex h-8 w-8 items-center justify-center text-fg-tertiary/60">
                            <Icon icon={Plus} className="h-4 w-4" />
                          </span>
                        )}
                        <span className="w-full truncate text-[10px] leading-3 text-fg">
                          {item ? itemLabel(item, t) : "—"}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => clearSlot(activeSlot)}
                    disabled={!activePlayer.inventory[activeSlot]}
                    className="h-8 rounded-control px-2 text-xs text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg disabled:opacity-40"
                  >
                    {t("createStudio.players.clearSlot")}
                  </button>
                  <span className="text-[11px] text-fg-tertiary tabular-nums">
                    {activeSlot < 3 ? t(`createArchive.${SLOT_LABEL_KEYS[activeSlot]}`) : activeSlot - 2}
                  </span>
                </div>
              </div>

              {/* Concentric: surface 16 = 8px inset + control 8 */}
              <div className="flex flex-col rounded-surface bg-fg/[0.04] p-2">
                <div className="flex h-8 items-center gap-2 rounded-control bg-elevated px-2">
                  <Icon icon={Search} className="h-3.5 w-3.5 text-fg-tertiary" />
                  <input
                    value={itemQuery}
                    onChange={(e) => setItemQuery(e.target.value)}
                    placeholder={t("inventory.searchPlaceholder")}
                    aria-label={t("inventory.searchPlaceholder")}
                    className="min-w-0 flex-1 bg-transparent text-xs text-fg outline-none placeholder:text-fg-tertiary"
                  />
                </div>
                <div className="mt-2 flex h-72 flex-col gap-1 overflow-y-auto">
                  {filteredItems.map((name) => {
                    const image = getItemImageFile(name);
                    const isCurrent = activePlayer.inventory[activeSlot] === name;
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => pickItem(name)}
                        className={cn(
                          "flex h-8 shrink-0 items-center gap-2 rounded-control px-2 text-left text-xs transition-colors duration-150",
                          isCurrent ? "bg-primary/12 font-medium text-fg" : "text-fg hover:bg-fg/[0.06]",
                        )}
                      >
                        {image && (
                          <img
                            src={`/icons/ETB_UI/${image}`}
                            alt=""
                            loading="lazy"
                            className="h-5 w-5 shrink-0 object-contain"
                            onError={(e) => {
                              e.currentTarget.style.visibility = "hidden";
                            }}
                          />
                        )}
                        <span className="truncate">{itemLabel(name, t)}</span>
                      </button>
                    );
                  })}
                  {filteredItems.length === 0 && (
                    <p className="px-2 py-4 text-center text-xs text-fg-tertiary">{t("inventory.searchEmpty")}</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-surface bg-fg/[0.03] text-fg-tertiary">
            <Icon icon={User} className="h-6 w-6" />
            <p className="text-xs">{t("createStudio.players.emptyPlayers")}</p>
          </div>
        )}
      </div>
    </BaseModal>
  );
}
