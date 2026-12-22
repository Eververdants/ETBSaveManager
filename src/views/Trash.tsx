import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/i18n/loader";
import { useToast } from "@/hooks/useToast";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import type { TrashedArchive } from "@/domain/archive/models";
import { formatFileSize } from "@/utils/formatFileSize";
import { cn } from "@/lib/utils";
import EmptyState, { ConfirmModal } from "@/components/ui/EmptyState";
import Icon from "@/components/ui/Icon";

export default function Trash() {
  const { t } = useI18n();
  const toast = useToast();
  const [items, setItems] = useState<TrashedArchive[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const [emptying, setEmptying] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [deleteTarget, setDeleteTarget] = useState<TrashedArchive | null>(null);
  const [showEmptyConfirm, setShowEmptyConfirm] = useState(false);
  const [overwriteTarget, setOverwriteTarget] = useState<TrashedArchive | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await tauriArchiveAdapter.loadTrashedArchives();
      if (!result.success) throw new Error(result.error);
      setItems(result.data ?? []);
    } catch {
      toast.showError(t("trash.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [toast, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const restore = async (item: TrashedArchive, overwrite = false) => {
    setBusyPath(item.originalPath);
    try {
      const result = await tauriArchiveAdapter.restoreArchive(item.originalPath, overwrite);
      if (result.success) {
        setItems((prev) => prev.filter((i) => i.originalPath !== item.originalPath));
        toast.showSuccess(t("trash.restore.success", { name: item.name }));
      } else if (result.errorType === "duplicate_name" && !overwrite) {
        setOverwriteTarget(item);
      } else {
        toast.showError(t("trash.restore.failed", { name: item.name }));
      }
    } catch {
      toast.showError(t("trash.restore.failed", { name: item.name }));
    } finally {
      setBusyPath(null);
    }
  };

  const permanentDelete = async (item: TrashedArchive) => {
    setBusyPath(item.originalPath);
    try {
      const result = await tauriArchiveAdapter.permanentDeleteArchive(item.originalPath);
      if (result.success) {
        setItems((prev) => prev.filter((i) => i.originalPath !== item.originalPath));
        toast.showSuccess(t("trash.delete.success", { name: item.name }));
      } else {
        toast.showError(t("trash.delete.failed", { name: item.name }));
      }
    } catch {
      toast.showError(t("trash.delete.failed", { name: item.name }));
    } finally {
      setBusyPath(null);
    }
  };

  const emptyTrash = async () => {
    const total = items.length;
    if (total === 0) return;
    setEmptying(true);
    setProgress({ current: 0, total });
    let success = 0;
    let failed = 0;
    const remaining: TrashedArchive[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      setProgress({ current: i + 1, total });
      try {
        const result = await tauriArchiveAdapter.permanentDeleteArchive(item.originalPath);
        if (result.success) success++;
        else {
          failed++;
          remaining.push(item);
        }
      } catch {
        failed++;
        remaining.push(item);
      }
    }
    setItems(remaining);
    setEmptying(false);
    setShowEmptyConfirm(false);
    if (failed === 0) toast.showSuccess(t("trash.emptyTrashConfirm.success", { count: success }));
    else toast.showError(t("trash.emptyTrashConfirm.partialFailed", { success, failed }));
  };

  const percent = progress.total ? Math.round((progress.current / progress.total) * 100) : 0;

  return (
    <div className="px-6 py-6 lg:px-8">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-tile bg-surface-2 text-fg-secondary">
            <Icon icon={["fas", "trash-can"]} />
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-fg">{t("trash.title")}</h1>
          {!loading && (
            <span className="rounded-pill bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-fg-secondary">
              {items.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || emptying}
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface/70 px-4 py-2 text-sm text-fg-secondary transition hover:bg-surface-hover hover:text-fg disabled:opacity-50"
          >
            <Icon icon={["fas", "refresh"]} className="text-xs" />
            {t("trash.refresh")}
          </button>
          <button
            type="button"
            disabled={loading || emptying || items.length === 0}
            onClick={() => setShowEmptyConfirm(true)}
            className="inline-flex items-center gap-2 rounded-pill bg-danger px-4 py-2 text-sm font-medium text-white transition hover:brightness-95 disabled:opacity-40"
          >
            <Icon icon={["fas", "trash"]} className="text-xs" />
            {t("trash.emptyTrash")}
          </button>
        </div>
      </header>

      {emptying && (
        <div className="mb-4 flex items-center gap-3 rounded-panel border border-line bg-surface px-4 py-3">
          <div className="h-2 flex-1 overflow-hidden rounded-pill bg-surface-2">
            <div className="h-full rounded-pill bg-primary transition-all" style={{ width: `${percent}%` }} />
          </div>
          <span className="text-xs text-fg-secondary">
            {progress.current} / {progress.total}
          </span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-3 py-24 text-fg-secondary">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-line border-t-primary" />
          {t("common.loading")}
        </div>
      ) : items.length === 0 ? (
        <div className="py-16">
          <EmptyState icon={["fas", "trash-can"]} title={t("trash.empty.title")} description={t("trash.empty.description")} />
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
          {items.map((item) => {
            const busy = busyPath === item.originalPath || emptying;
            const diffTone: Record<string, string> = {
              easy: "bg-ok-soft text-ok",
              normal: "bg-info-soft text-info",
              hard: "bg-warn-soft text-warn",
              nightmare: "bg-danger-soft text-danger",
            };
            return (
              <div
                key={item.originalPath}
                className={cn(
                  "flex flex-col gap-3 rounded-card border border-line bg-card p-5 shadow-card transition",
                  busy && "pointer-events-none opacity-60",
                )}
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-tile bg-surface-2 text-fg-tertiary">
                    <Icon icon={["fas", "file"]} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold text-fg" title={item.name}>
                      {item.name}
                    </h3>
                    {item.difficulty && (
                      <span
                        className={cn(
                          "mt-1 inline-block rounded-pill px-2 py-0.5 text-[10px] font-semibold",
                          diffTone[item.difficulty.toLowerCase()] ?? "bg-surface-2 text-fg-secondary",
                        )}
                      >
                        {item.difficulty}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-fg-tertiary">
                  {item.date && (
                    <span className="inline-flex items-center gap-1">
                      <Icon icon={["fas", "clock"]} />
                      {item.date}
                    </span>
                  )}
                  {item.mode && (
                    <span className="inline-flex items-center gap-1">
                      <Icon icon={["fas", "user-group"]} />
                      {item.mode}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Icon icon={["fas", "database"]} />
                    {formatFileSize(item.fileSize)}
                  </span>
                </div>
                <div className="mt-auto flex gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void restore(item)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-pill bg-primary px-3 py-2 text-xs font-medium text-white transition hover:bg-primary-hover disabled:opacity-50"
                  >
                    <Icon icon={["fas", "rotate-left"]} />
                    {t("trash.card.restore")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setDeleteTarget(item)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-pill border border-line bg-surface-2 px-3 py-2 text-xs font-medium text-danger transition hover:bg-danger-soft disabled:opacity-50"
                  >
                    <Icon icon={["fas", "trash"]} />
                    {t("trash.card.delete")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmModal
        show={Boolean(deleteTarget)}
        title={t("trash.delete.confirmTitle")}
        message={t("trash.delete.confirmMessage", { name: deleteTarget?.name ?? "" })}
        description={t("trash.delete.confirmDescription")}
        type="danger"
        confirmText={t("trash.delete.confirm")}
        cancelText={t("confirmModal.cancel")}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) void permanentDelete(target);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        show={showEmptyConfirm}
        title={t("trash.emptyTrashConfirm.title")}
        message={t("trash.emptyTrashConfirm.message", { count: items.length })}
        description={t("trash.emptyTrashConfirm.description")}
        type="danger"
        confirmText={t("trash.emptyTrashConfirm.confirm")}
        cancelText={t("confirmModal.cancel")}
        loading={emptying}
        onConfirm={() => void emptyTrash()}
        onCancel={() => !emptying && setShowEmptyConfirm(false)}
      />

      <ConfirmModal
        show={Boolean(overwriteTarget)}
        title={t("trash.restore.conflictTitle")}
        message={t("trash.restore.conflictMessage", { name: overwriteTarget?.name ?? "" })}
        description={t("trash.restore.conflictDescription")}
        type="warning"
        confirmText={t("trash.restore.conflictConfirm")}
        cancelText={t("confirmModal.cancel")}
        onConfirm={() => {
          const target = overwriteTarget;
          setOverwriteTarget(null);
          if (target) void restore(target, true);
        }}
        onCancel={() => setOverwriteTarget(null)}
      />
    </div>
  );
}
