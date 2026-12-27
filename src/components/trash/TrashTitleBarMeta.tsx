import { useMemo } from "react";
import { Trash2 } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useTrashStore } from "@/stores/trashStore";
import { formatFileSize } from "@/utils/formatFileSize";
import { filterTrashArchives } from "@/utils/trashArchive";
import Icon from "@/components/ui/Icon";

/** Route-scoped trash count and size, placed on the titlebar right of the search capsule. */
export default function TrashTitleBarMeta() {
  const { t } = useI18n();
  const items = useTrashStore((s) => s.items);
  const loading = useTrashStore((s) => s.loading);
  const query = useTrashStore((s) => s.query);
  const difficulty = useTrashStore((s) => s.difficulty);

  const shown = useMemo(
    () => filterTrashArchives(items, { query, difficulty, sortBy: "recent" }),
    [difficulty, items, query],
  );
  const bytes = useMemo(() => shown.reduce((sum, item) => sum + item.fileSize, 0), [shown]);

  if (loading && items.length === 0) {
    return (
      <div aria-hidden="true" className="mr-4 flex h-8 shrink-0 items-center">
        <span className="h-4 w-16 animate-pulse rounded-mark bg-fg/[0.06]" />
      </div>
    );
  }

  const label = t("trash.metaLabel", { count: shown.length, size: formatFileSize(bytes) });
  return (
    <div
      data-trash-meta=""
      data-tauri-drag-region="false"
      aria-label={label}
      title={label}
      className="mr-4 flex h-8 shrink-0 items-center gap-2 text-xs tabular-nums text-fg-secondary"
    >
      <Icon icon={Trash2} className="h-3.5 w-3.5 text-fg-tertiary" />
      <span>{shown.length}</span>
      <span aria-hidden="true" className="text-fg-tertiary">
        ·
      </span>
      <span>{formatFileSize(bytes)}</span>
    </div>
  );
}
