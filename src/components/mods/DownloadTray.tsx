import { ChevronDown, Download, FolderOpen, X } from "lucide-react";
import { openPath } from "@tauri-apps/plugin-opener";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import { nexusDownloads, resolveNexusError } from "@/services/nexusService";
import { useDownloadStore, type DownloadItem } from "@/stores/downloadStore";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function parentDir(path: string): string {
  const index = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return index > 0 ? path.slice(0, index) : path;
}

export function DownloadTray() {
  const { t } = useI18n();
  const items = useDownloadStore((s) => s.items);
  const collapsed = useDownloadStore((s) => s.collapsed);
  const setCollapsed = useDownloadStore((s) => s.setCollapsed);
  const clearFinished = useDownloadStore((s) => s.clearFinished);

  if (items.length === 0) return null;

  const activeCount = items.filter((item) => item.state === "downloading").length;
  const finishedCount = items.length - activeCount;

  return (
    <div className="fixed right-6 bottom-6 z-[240] w-[360px] max-w-[calc(100vw-48px)]">
      <div className="overflow-hidden rounded-surface bg-elevated shadow-media">
        <div className="flex items-center gap-2 px-4 py-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-primary/10 text-primary">
            <Icon icon={Download} className="h-4 w-4" />
          </span>
          <span className="text-sm font-semibold text-fg">{t("mods.nexus.download.trayTitle")}</span>
          {activeCount > 0 && (
            <span className="inline-flex items-center rounded-pill bg-primary/12 px-2 py-1 text-xs font-medium leading-none tabular-nums text-primary">
              {activeCount}
            </span>
          )}
          <div className="ml-auto flex items-center gap-1">
            {finishedCount > 0 && (
              <button
                type="button"
                onClick={clearFinished}
                className="inline-flex h-8 items-center rounded-control px-2 text-xs text-fg-tertiary transition-colors duration-150 hover:bg-fg/[0.05] hover:text-fg"
              >
                {t("mods.nexus.download.clearFinished")}
              </button>
            )}
            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              aria-label={collapsed ? t("mods.nexus.download.expand") : t("mods.nexus.download.collapse")}
              className="flex h-8 w-8 items-center justify-center rounded-control text-fg-tertiary transition-colors duration-150 hover:bg-fg/[0.05] hover:text-fg"
            >
              <Icon
                icon={ChevronDown}
                className={cn("h-4 w-4 transition-transform duration-150", collapsed && "rotate-180")}
              />
            </button>
          </div>
        </div>

        {!collapsed && (
          <div className="flex max-h-[320px] flex-col gap-1 overflow-y-auto px-4 pb-4">
            {items.map((item) => (
              <DownloadRow key={item.id} item={item} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function DownloadRow({ item }: { item: DownloadItem }) {
  const { t } = useI18n();
  const remove = useDownloadStore((s) => s.remove);

  const percent = item.total > 0 ? Math.min(100, Math.round((item.received / item.total) * 100)) : null;
  const completed = item.state === "completed";
  const failed = item.state === "failed";
  const cancelled = item.state === "cancelled";
  const downloading = item.state === "downloading";

  const stateLabel = item.pending
    ? t("mods.nexus.download.preparing")
    : completed
      ? t("mods.nexus.download.completed")
      : failed
        ? t("mods.nexus.download.failed")
        : cancelled
          ? t("mods.nexus.download.cancelled")
          : percent !== null
            ? `${percent}%`
            : formatBytes(item.received);

  const barWidth = completed || failed ? "100%" : downloadedWidth(percent);
  const barTone = completed ? "bg-ok" : failed ? "bg-danger" : cancelled ? "bg-fg-tertiary" : "bg-primary";

  const handleOpen = async () => {
    if (!item.path) return;
    try {
      await openPath(parentDir(item.path));
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };

  const handleCancel = async () => {
    try {
      await nexusDownloads.cancel(item.id);
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };

  return (
    <div className="rounded-control bg-surface-2 p-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-fg" title={item.file_name}>
          {item.file_name || t("mods.nexus.download.preparing")}
        </span>
        <span
          className={cn(
            "shrink-0 text-xs tabular-nums",
            failed ? "text-danger" : completed ? "text-ok" : "text-fg-tertiary",
          )}
        >
          {stateLabel}
        </span>
      </div>

      <div className="mt-2 h-1 overflow-hidden rounded-pill bg-fg/[0.08]">
        <div
          className={cn(
            "h-full rounded-pill transition-[width] duration-200 ease-out",
            barTone,
            downloading && percent === null && "w-1/3 animate-pulse",
          )}
          style={downloading && percent === null ? undefined : { width: barWidth }}
        />
      </div>

      <div className="mt-2 flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-xs text-fg-tertiary" title={item.mod_name}>
          {item.mod_name}
        </span>
        <span className="shrink-0 text-xs tabular-nums text-fg-tertiary">
          {item.total > 0 ? `${formatBytes(item.received)} / ${formatBytes(item.total)}` : formatBytes(item.received)}
        </span>
        {downloading ? (
          <button
            type="button"
            onClick={() => void handleCancel()}
            aria-label={t("mods.nexus.download.cancel")}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-tertiary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-danger"
          >
            <Icon icon={X} className="h-4 w-4" />
          </button>
        ) : completed ? (
          <button
            type="button"
            onClick={() => void handleOpen()}
            aria-label={t("mods.nexus.download.openFolder")}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-tertiary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
          >
            <Icon icon={FolderOpen} className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => remove(item.id)}
            aria-label={t("mods.nexus.download.dismiss")}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-tertiary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
          >
            <Icon icon={X} className="h-4 w-4" />
          </button>
        )}
      </div>

      {failed && item.error && (
        <p className="mt-2 text-xs leading-5 text-danger">{resolveNexusError(new Error(item.error), t)}</p>
      )}
    </div>
  );
}

function downloadedWidth(percent: number | null): string {
  if (percent === null) return "33%";
  return `${Math.max(2, percent)}%`;
}

export default DownloadTray;
