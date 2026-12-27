import { useMemo, useState } from "react";
import { Ban, Check, Plus, Search, X } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { ITEM_ID_BY_NAME } from "@/utils/itemIdMap";
import { getItemImageFile } from "@/utils/itemImage";
import { cn } from "@/lib/utils";
import BaseModal from "@/components/ui/BaseModal";
import Icon from "@/components/ui/Icon";

export interface InventoryEditorProps {
  playerName: string;
  inventory: Array<string | null>;
  onChange: (slotIndex: number, item: string | null) => void;
  label?: string;
}

const SLOT_LABELS = ["mainHand", "offHand1", "offHand2"] as const;

function itemLabel(name: string, t: (key: string, fallback?: string) => string): string {
  return t(`inventory.items.${name}`, name);
}

export default function InventoryEditor({ playerName, inventory, onChange, label }: InventoryEditorProps) {
  const { t } = useI18n();
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const itemNames = useMemo(() => Object.keys(ITEM_ID_BY_NAME), []);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return itemNames;
    return itemNames.filter((name) => {
      const labelText = itemLabel(name, t).toLowerCase();
      return name.toLowerCase().includes(q) || labelText.includes(q);
    });
  }, [itemNames, query, t]);

  const filledCount = inventory.reduce((count, item) => count + (item ? 1 : 0), 0);
  const currentSlotItem = editingSlot !== null ? inventory[editingSlot] : null;

  const openSlot = (index: number) => {
    setQuery("");
    setEditingSlot(index);
  };

  const pick = (item: string | null) => {
    if (editingSlot !== null) onChange(editingSlot, item);
    setEditingSlot(null);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs font-medium text-fg-secondary">
          {label ?? t("createArchive.editInventoryFor", { playerName })}
        </h3>
        <span className="inline-flex h-5 items-center rounded-pill bg-fg/[0.06] px-2 text-xs tabular-nums text-fg-secondary">
          {filledCount}/12
        </span>
      </div>

      <div className="grid grid-cols-4 gap-2 min-[480px]:grid-cols-6">
        {Array.from({ length: 12 }).map((_, index) => {
          const item = inventory[index];
          const image = item ? getItemImageFile(item) : null;
          const slotLabel = index < 3 ? t(`createArchive.${SLOT_LABELS[index]}`) : String(index + 1 - 3);
          const accessibleLabel = item
            ? `${slotLabel}: ${itemLabel(item, t)}`
            : `${slotLabel}: ${t("inventory.emptySlot")}`;
          return (
            <button
              key={index}
              type="button"
              aria-label={accessibleLabel}
              onClick={() => openSlot(index)}
              className={cn(
                "flex h-24 flex-col items-center justify-between rounded-control p-2 text-center transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-1 active:scale-[0.96]",
                item ? "bg-primary/[0.09] hover:bg-primary/[0.14]" : "bg-fg/[0.035] hover:bg-fg/[0.07]",
              )}
            >
              <span className="w-full truncate text-[10px] leading-3 text-fg-tertiary">{slotLabel}</span>
              {item && image ? (
                <img
                  src={`/icons/ETB_UI/${image}`}
                  alt=""
                  className="h-8 w-8 object-contain drop-shadow-sm"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-control bg-fg/[0.04] text-fg-tertiary">
                  <Icon icon={Plus} className="h-4 w-4" />
                </span>
              )}
              <span className={cn("w-full truncate text-xs leading-4", item ? "text-fg" : "text-fg-tertiary/70")}>
                {item ? itemLabel(item, t) : "—"}
              </span>
            </button>
          );
        })}
      </div>

      <BaseModal
        visible={editingSlot !== null}
        onClose={() => setEditingSlot(null)}
        title={t("inventory.selectItem")}
        maxWidth="680px"
      >
        <div className="flex flex-col gap-3">
          <div className="flex h-10 items-center gap-2 rounded-control bg-fg/[0.05] pr-2 pl-3 transition-[background-color,box-shadow] duration-200 focus-within:bg-elevated focus-within:ring-2 focus-within:ring-primary/25">
            <Icon icon={Search} className="h-4 w-4 text-fg-tertiary" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("inventory.searchPlaceholder")}
              className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-tertiary"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={t("inventory.clearSearch")}
                className="flex h-8 w-8 items-center justify-center rounded-control text-fg-tertiary hover:bg-fg/[0.06] hover:text-fg"
              >
                <Icon icon={X} className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs tabular-nums text-fg-tertiary">
              {t("inventory.resultCount", { count: filtered.length, total: itemNames.length })}
            </span>
            {currentSlotItem && (
              <button
                type="button"
                onClick={() => pick(null)}
                className="inline-flex h-8 items-center gap-2 rounded-control bg-danger-soft px-3 text-xs font-medium text-danger transition-opacity hover:opacity-90"
              >
                <Icon icon={Ban} className="h-3 w-3" />
                {t("inventory.removeItem")}
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="flex min-h-32 items-center justify-center text-sm text-fg-tertiary">
              {t("inventory.searchEmpty")}
            </div>
          ) : (
            <div className="grid max-h-[44vh] grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2 overflow-y-auto p-1">
              {filtered.map((name) => {
                const image = getItemImageFile(name);
                const current = currentSlotItem === name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => pick(name)}
                    className={cn(
                      "relative flex h-24 flex-col items-center justify-center gap-2 rounded-control p-2 text-center transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-1",
                      current ? "bg-primary/12 text-primary" : "bg-surface-2/60 text-fg hover:bg-surface-hover",
                    )}
                  >
                    {current && (
                      <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-white">
                        <Icon icon={Check} className="h-3 w-3" />
                      </span>
                    )}
                    {image && (
                      <img
                        src={`/icons/ETB_UI/${image}`}
                        alt=""
                        className="h-8 w-8 object-contain"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    )}
                    <span className="w-full truncate text-xs">{itemLabel(name, t)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </BaseModal>
    </div>
  );
}
