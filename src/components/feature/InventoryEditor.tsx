import { useMemo, useState } from "react";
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
}

const SLOT_LABELS = ["mainHand", "offHand1", "offHand2"] as const;

function itemLabel(name: string, t: (key: string, fallback?: string) => string): string {
  return t(`inventory.items.${name}`, name);
}

export default function InventoryEditor({ playerName, inventory, onChange }: InventoryEditorProps) {
  const { t } = useI18n();
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const itemNames = useMemo(() => Object.keys(ITEM_ID_BY_NAME), []);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return itemNames;
    return itemNames.filter((name) => {
      const label = itemLabel(name, t).toLowerCase();
      return name.toLowerCase().includes(q) || label.includes(q);
    });
  }, [itemNames, query, t]);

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
      <div className="text-xs font-medium text-fg-secondary">
        {t("createArchive.editInventoryFor", { playerName })}
      </div>
      <div className="grid grid-cols-4 gap-2.5">
        {Array.from({ length: 12 }).map((_, index) => {
          const item = inventory[index];
          const image = item ? getItemImageFile(item) : null;
          const label =
            index < 3
              ? t(`createArchive.${SLOT_LABELS[index]}`)
              : t("createArchive.slot", { number: index + 1 - 3 });
          return (
            <button
              key={index}
              type="button"
              onClick={() => openSlot(index)}
              className={cn(
                "flex aspect-square flex-col items-center justify-center gap-1.5 rounded-tile border p-2 text-center transition-all duration-150",
                item
                  ? "border-primary/30 bg-[color-mix(in_srgb,var(--primary)_10%,transparent)] hover:border-primary/60"
                  : "border-dashed border-line bg-surface-2/50 hover:border-primary/40 hover:bg-surface-hover",
              )}
            >
              {item && image ? (
                <img
                  src={`/icons/ETB_UI/${image}`}
                  alt=""
                  className="h-10 w-10 object-contain"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = "none";
                  }}
                />
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-pill bg-surface-2 text-fg-tertiary">
                  <Icon icon={["fas", "plus"]} className="text-xs" />
                </span>
              )}
              <span className="w-full truncate text-[10px] leading-tight text-fg-secondary">
                {item ? itemLabel(item, t) : label}
              </span>
            </button>
          );
        })}
      </div>

      <BaseModal
        visible={editingSlot !== null}
        onClose={() => setEditingSlot(null)}
        title={t("inventory.selectItem")}
        maxWidth="640px"
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 rounded-pill border border-line bg-surface px-4 py-2">
            <Icon icon={["fas", "search"]} className="text-xs text-fg-tertiary" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("inventory.searchPlaceholder")}
              className="flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-tertiary"
            />
          </div>
          <div className="text-[11px] text-fg-tertiary">
            {t("inventory.resultCount", { count: filtered.length, total: itemNames.length })}
          </div>
          <div className="grid max-h-[42vh] grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2 overflow-y-auto pr-1">
            <button
              type="button"
              onClick={() => pick(null)}
              className="flex flex-col items-center justify-center gap-1.5 rounded-tile border border-dashed border-line p-2 text-xs text-fg-tertiary transition hover:border-danger/40 hover:text-danger"
            >
              <Icon icon={["fas", "ban"]} />
              {t("inventory.removeItem")}
            </button>
            {filtered.map((name) => {
              const image = getItemImageFile(name);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => pick(name)}
                  className="flex flex-col items-center gap-1 rounded-tile border border-line bg-surface-2/40 p-2 text-center transition hover:border-primary/50 hover:bg-surface-hover"
                >
                  {image && (
                    <img
                      src={`/icons/ETB_UI/${image}`}
                      alt=""
                      className="h-9 w-9 object-contain"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                  )}
                  <span className="w-full truncate text-[10px] text-fg-secondary">{itemLabel(name, t)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </BaseModal>
    </div>
  );
}
