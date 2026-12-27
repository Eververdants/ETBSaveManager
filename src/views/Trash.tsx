import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, SearchX, Trash2, TriangleAlert } from "lucide-react";
import { tauriArchiveAdapter as adapter } from "@/adapters/tauri/archiveAdapter";
import ConfirmModal from "@/components/ui/ConfirmModal";
import Icon from "@/components/ui/Icon";
import TrashCard from "@/components/trash/TrashCard";
import TrashDock from "@/components/trash/TrashDock";
import TrashSearch from "@/components/trash/TrashSearch";
import { SIDEBAR_LAYOUT } from "@/components/layout/chromeLayout";
import type { TrashedArchive } from "@/domain/archive/models";
import { useI18n } from "@/i18n/loader";
import { useToast } from "@/hooks/useToast";
import { useGridFlow } from "@/hooks/useGridFlow";
import { useArchiveStore } from "@/stores/archiveStore";
import { cardExitDurationMs } from "@/utils/deleteMotion";
import { formatFileSize } from "@/utils/formatFileSize";
import {
  deleteTrashItems,
  filterTrashArchives,
  restoreTrashItems,
  type TrashGridDensity,
  type TrashSortMode,
} from "@/utils/trashArchive";
import { cn } from "@/lib/utils";

const PREF_KEY = "etb-trash-view-preferences";
const GRID_RATIO = 0.7;
const GRID_EXTRA_HEIGHT = 56;
const SKELETON_COUNT = 10;

interface ViewPreferences {
  sortBy: TrashSortMode;
  density: TrashGridDensity;
}

function readViewPreferences(): ViewPreferences {
  try {
    const raw = window.sessionStorage.getItem(PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ViewPreferences>;
      return {
        sortBy: parsed.sortBy === "name" || parsed.sortBy === "size" ? parsed.sortBy : "recent",
        density: parsed.density === "compact" ? "compact" : "comfortable",
      };
    }
  } catch {
    // Fall through to defaults when storage is unavailable.
  }
  return { sortBy: "recent", density: "comfortable" };
}

interface TrashUndoEntry {
  label: string;
  run: () => Promise<boolean>;
}

function refreshHomeArchivesSilently() {
  void useArchiveStore
    .getState()
    .load({ silent: true })
    .catch(() => undefined);
}

export default function Trash() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [initialPrefs] = useState(readViewPreferences);

  const [items, setItems] = useState<TrashedArchive[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [leavingPaths, setLeavingPaths] = useState<ReadonlySet<string>>(() => new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);

  const [query, setQuery] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [sortBy, setSortBy] = useState<TrashSortMode>(initialPrefs.sortBy);
  const [density, setDensity] = useState<TrashGridDensity>(initialPrefs.density);

  const [multiSelect, setMultiSelect] = useState(false);
  const [selectedPaths, setSelectedPaths] = useState<ReadonlySet<string>>(() => new Set());
  const [deleteTargets, setDeleteTargets] = useState<TrashedArchive[] | null>(null);
  const [emptyConfirm, setEmptyConfirm] = useState(false);
  const [conflictItems, setConflictItems] = useState<TrashedArchive[] | null>(null);
  const [scrollable, setScrollable] = useState(false);

  const gridRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const batchBusyRef = useRef(false);
  const inFlightRef = useRef(new Set<string>());
  const undoStackRef = useRef<TrashUndoEntry[]>([]);

  const load = useCallback(
    async (silent = false) => {
      if (batchBusyRef.current) return;
      const seq = ++loadSeqRef.current;
      if (!silent) {
        setInitialLoading(true);
        setLoadError(false);
      } else {
        setRefreshing(true);
      }
      try {
        const result = await adapter.loadTrashedArchives();
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        if (!result.success) throw new Error(result.error || "load trash failed");
        setItems(result.data ?? []);
        setLoadError(false);
      } catch {
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        if (silent) toast.showError(t("trash.loadFailed"));
        else setLoadError(true);
      } finally {
        if (mountedRef.current && seq === loadSeqRef.current) {
          setInitialLoading(false);
          setRefreshing(false);
        }
      }
    },
    [t, toast],
  );

  useEffect(() => {
    mountedRef.current = true;
    void load(false);
    return () => {
      mountedRef.current = false;
      loadSeqRef.current += 1;
    };
  }, [load]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(PREF_KEY, JSON.stringify({ sortBy, density } satisfies ViewPreferences));
    } catch {
      // Session preference persistence is best-effort.
    }
  }, [density, sortBy]);

  const setPathsLeaving = useCallback((paths: string[], leaving: boolean) => {
    setLeavingPaths((prev) => {
      const next = new Set(prev);
      for (const path of paths) {
        if (leaving) next.add(path);
        else next.delete(path);
      }
      return next;
    });
  }, []);

  const visibleItems = useMemo(
    () => filterTrashArchives(items, { query, difficulty, sortBy, locale }),
    [difficulty, items, locale, query, sortBy],
  );

  useGridFlow(gridRef, [visibleItems, leavingPaths, density], {
    minColumnWidth: density === "compact" ? 180 : 248,
    gap: density === "compact" ? 12 : 16,
    ratio: GRID_RATIO,
    extraHeight: GRID_EXTRA_HEIGHT,
  });

  const totalBytes = useMemo(() => items.reduce((sum, item) => sum + item.fileSize, 0), [items]);
  const selectableVisible = useMemo(
    () => visibleItems.filter((item) => !leavingPaths.has(item.originalPath)),
    [leavingPaths, visibleItems],
  );
  const selectedCount = useMemo(
    () => items.reduce((count, item) => count + (selectedPaths.has(item.originalPath) ? 1 : 0), 0),
    [items, selectedPaths],
  );
  const isAllSelected =
    selectableVisible.length > 0 && selectableVisible.every((item) => selectedPaths.has(item.originalPath));

  useEffect(() => {
    const known = new Set(items.map((item) => item.originalPath));
    setSelectedPaths((prev) => {
      const next = new Set([...prev].filter((path) => known.has(path)));
      return next.size === prev.size ? prev : next;
    });
  }, [items]);

  const exitMultiSelect = useCallback(() => {
    setMultiSelect(false);
    setSelectedPaths(new Set());
  }, []);

  const handleToggleSelect = useCallback((path: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  const handleToggleSelectAll = useCallback(() => {
    setSelectedPaths((prev) => {
      const allSelected =
        selectableVisible.length > 0 && selectableVisible.every((item) => prev.has(item.originalPath));
      return allSelected ? new Set() : new Set(selectableVisible.map((item) => item.originalPath));
    });
  }, [selectableVisible]);

  const removeSucceeded = useCallback((succeeded: TrashedArchive[]) => {
    if (!succeeded.length) return;
    const paths = new Set(succeeded.map((item) => item.originalPath));
    setItems((prev) => prev.filter((item) => !paths.has(item.originalPath)));
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      paths.forEach((path) => next.delete(path));
      return next;
    });
    setLeavingPaths((prev) => {
      const next = new Set(prev);
      paths.forEach((path) => next.delete(path));
      return next;
    });
  }, []);

  const createRestoreUndo = useCallback(
    (restored: TrashedArchive[]) => {
      const remaining = new Map(restored.map((item) => [item.originalPath, item]));
      const label =
        restored.length === 1
          ? t("trash.batch.restoreOneDescription", { name: restored[0].name })
          : t("trash.batch.restoreDescription", { count: restored.length });
      let running = false;
      let finished = false;

      const entry: TrashUndoEntry = {
        label,
        run: async () => {
          if (finished || running) return false;
          running = true;
          try {
            const reTrashed: TrashedArchive[] = [];
            for (const item of Array.from(remaining.values())) {
              let ok = false;
              try {
                ok = (await adapter.softDeleteArchive(item.originalPath)).success;
              } catch {
                ok = false;
              }
              if (ok) {
                remaining.delete(item.originalPath);
                reTrashed.push(item);
              }
            }
            if (reTrashed.length) {
              setItems((prev) => {
                const existing = new Set(prev.map((item) => item.originalPath));
                return [...prev, ...reTrashed.filter((item) => !existing.has(item.originalPath))];
              });
              refreshHomeArchivesSilently();
            }
            if (remaining.size > 0) throw new Error("partial undo failed");
            finished = true;
            return true;
          } finally {
            running = false;
          }
        },
      };
      undoStackRef.current = [...undoStackRef.current.slice(-19), entry];
      return entry;
    },
    [t],
  );

  const triggerUndo = useCallback(
    async (entry: TrashUndoEntry) => {
      try {
        const performed = await entry.run();
        if (!performed) return;
        undoStackRef.current = undoStackRef.current.filter((candidate) => candidate !== entry);
        if (mountedRef.current) toast.showInfo(t("archive.actions.undone", { desc: entry.label }));
      } catch {
        if (mountedRef.current) toast.showError(t("archive.actions.undoFailed"));
      }
    },
    [t, toast],
  );

  const executeRestore = useCallback(
    async (requested: TrashedArchive[], overwrite: boolean) => {
      if (batchBusyRef.current) return;
      const targets = requested.filter((item) => !inFlightRef.current.has(item.originalPath));
      if (!targets.length) return;
      targets.forEach((item) => inFlightRef.current.add(item.originalPath));

      const trackBatch = targets.length > 1;
      if (trackBatch) {
        batchBusyRef.current = true;
        setBatchBusy(true);
        setProgress({ current: 0, total: targets.length });
      }
      const startedAt = performance.now();
      setPathsLeaving(
        targets.map((item) => item.originalPath),
        true,
      );

      try {
        const outcome = await restoreTrashItems(
          targets,
          (originalPath, shouldOverwrite) => adapter.restoreArchive(originalPath, shouldOverwrite),
          {
            overwrite,
            onSettled: (item, kind, processed) => {
              if (kind !== "restored") setPathsLeaving([item.originalPath], false);
              if (trackBatch && mountedRef.current) {
                setProgress({ current: processed, total: targets.length });
              }
            },
          },
        );

        if (outcome.succeeded.length) {
          const remainingExit = Math.max(0, cardExitDurationMs() - (performance.now() - startedAt));
          if (remainingExit > 0) {
            await new Promise<void>((resolve) => window.setTimeout(resolve, remainingExit));
          }
          if (!mountedRef.current) return;
          removeSucceeded(outcome.succeeded);
        }
        if (!mountedRef.current) return;
        if (trackBatch) exitMultiSelect();
        if (outcome.succeeded.length) refreshHomeArchivesSilently();

        const undoEntry = !overwrite && outcome.succeeded.length ? createRestoreUndo(outcome.succeeded) : null;
        const undoOptions = undoEntry
          ? { actions: [{ text: t("archive.actions.undo"), onClick: () => void triggerUndo(undoEntry) }] }
          : undefined;

        if (!trackBatch) {
          if (outcome.succeeded.length) {
            toast.showSuccess(t("trash.restore.success"), undoOptions);
          } else if (outcome.conflicts.length) {
            setConflictItems(outcome.conflicts);
          } else {
            toast.showError(t("trash.restore.failed"));
          }
          return;
        }

        if (outcome.failed.length) {
          toast.showError(
            t("trash.batch.restorePartial", { success: outcome.succeeded.length, failed: outcome.failed.length }),
          );
        } else if (outcome.succeeded.length) {
          toast.showSuccess(t("trash.batch.restoreSuccess", { count: outcome.succeeded.length }), undoOptions);
        }
        if (outcome.conflicts.length) setConflictItems(outcome.conflicts);
      } finally {
        targets.forEach((item) => inFlightRef.current.delete(item.originalPath));
        if (trackBatch) {
          batchBusyRef.current = false;
          if (mountedRef.current) {
            setBatchBusy(false);
            setProgress(null);
          }
        }
      }
    },
    [createRestoreUndo, exitMultiSelect, removeSucceeded, setPathsLeaving, t, toast, triggerUndo],
  );

  const executeDelete = useCallback(
    async (requested: TrashedArchive[], source: "single" | "batch" | "empty") => {
      if (batchBusyRef.current) return;
      const targets = requested.filter((item) => !inFlightRef.current.has(item.originalPath));
      if (!targets.length) return;
      targets.forEach((item) => inFlightRef.current.add(item.originalPath));

      const trackBatch = source !== "single";
      if (trackBatch) {
        batchBusyRef.current = true;
        setBatchBusy(true);
        setProgress({ current: 0, total: targets.length });
      }
      const startedAt = performance.now();
      setPathsLeaving(
        targets.map((item) => item.originalPath),
        true,
      );

      try {
        const outcome = await deleteTrashItems(
          targets,
          (originalPath) => adapter.permanentDeleteArchive(originalPath),
          (item, deleted, processed) => {
            if (!deleted) setPathsLeaving([item.originalPath], false);
            if (trackBatch && mountedRef.current) {
              setProgress({ current: processed, total: targets.length });
            }
          },
        );

        if (outcome.succeeded.length) {
          const remainingExit = Math.max(0, cardExitDurationMs() - (performance.now() - startedAt));
          if (remainingExit > 0) {
            await new Promise<void>((resolve) => window.setTimeout(resolve, remainingExit));
          }
          if (!mountedRef.current) return;
          removeSucceeded(outcome.succeeded);
        }
        if (!mountedRef.current) return;
        if (trackBatch) exitMultiSelect();

        if (source === "single") {
          const name = targets[0].name;
          if (outcome.failed.length) toast.showError(t("trash.delete.failed", { name }));
          else toast.showSuccess(t("trash.delete.success", { name }));
        } else if (source === "batch") {
          if (outcome.failed.length) {
            toast.showError(
              t("trash.batch.deletePartial", { success: outcome.succeeded.length, failed: outcome.failed.length }),
            );
          } else {
            toast.showSuccess(t("trash.batch.deleteSuccess", { count: outcome.succeeded.length }));
          }
        } else if (outcome.failed.length) {
          toast.showWarning(
            t("trash.emptyTrashConfirm.partialFailed", {
              success: outcome.succeeded.length,
              failed: outcome.failed.length,
            }),
          );
        } else {
          toast.showSuccess(t("trash.emptyTrashConfirm.success", { count: outcome.succeeded.length }));
        }
      } finally {
        targets.forEach((item) => inFlightRef.current.delete(item.originalPath));
        if (trackBatch) {
          batchBusyRef.current = false;
          if (mountedRef.current) {
            setBatchBusy(false);
            setProgress(null);
          }
        }
      }
    },
    [exitMultiSelect, removeSucceeded, setPathsLeaving, t, toast],
  );

  const handleCardRestore = useCallback((item: TrashedArchive) => void executeRestore([item], false), [executeRestore]);
  const handleCardDelete = useCallback((item: TrashedArchive) => setDeleteTargets([item]), []);
  const handleRestoreSelected = useCallback(() => {
    const targets = items.filter((item) => selectedPaths.has(item.originalPath));
    if (targets.length) void executeRestore(targets, false);
  }, [executeRestore, items, selectedPaths]);
  const handleDeleteSelected = useCallback(() => {
    const targets = items.filter((item) => selectedPaths.has(item.originalPath));
    if (targets.length) setDeleteTargets(targets);
  }, [items, selectedPaths]);

  const hasModalOpen = Boolean(deleteTargets?.length || emptyConfirm || conflictItems?.length);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditing =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !event.shiftKey) {
        if (isEditing || hasModalOpen) return;
        const entry = undoStackRef.current[undoStackRef.current.length - 1];
        if (!entry) return;
        event.preventDefault();
        void triggerUndo(entry);
        return;
      }
      if (event.key === "Escape" && multiSelect && !hasModalOpen && !batchBusy) {
        event.preventDefault();
        exitMultiSelect();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [batchBusy, exitMultiSelect, hasModalOpen, multiSelect, triggerUndo]);

  const hasCards =
    !(initialLoading && items.length === 0) &&
    !(loadError && items.length === 0) &&
    (visibleItems.length > 0 || leavingPaths.size > 0);

  useEffect(() => {
    const update = () => {
      const main = rootRef.current?.closest("main");
      if (main) setScrollable(main.scrollHeight > main.clientHeight + 1);
    };
    update();
    window.addEventListener("resize", update);
    const resizeObserver = new ResizeObserver(update);
    if (rootRef.current) resizeObserver.observe(rootRef.current);
    return () => {
      window.removeEventListener("resize", update);
      resizeObserver.disconnect();
    };
  }, [density, hasCards, visibleItems.length]);

  const showEmptyTrash = !initialLoading && !loadError && items.length === 0;
  const showNoResults =
    !initialLoading && !loadError && items.length > 0 && visibleItems.length === 0 && leavingPaths.size === 0;
  const singleConflict = (conflictItems?.length ?? 0) === 1;

  return (
    <div ref={rootRef} className="flex min-h-full flex-col px-6 pt-6 pb-24">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="text-xl font-semibold tracking-tight text-fg">{t("trash.title")}</h1>
          {!initialLoading && !loadError && (
            <span className="flex h-6 items-center rounded-pill bg-surface-2 px-2 text-[11px] font-medium tabular-nums text-fg-secondary">
              {items.length}
              <span className="mx-1 text-fg-tertiary">·</span>
              {formatFileSize(totalBytes)}
            </span>
          )}
        </div>

        <TrashSearch
          query={query}
          onQueryChange={setQuery}
          difficulty={difficulty}
          onDifficultyChange={setDifficulty}
        />
      </div>

      <div ref={gridRef} className={cn("relative", !hasCards && "flex-1")}>
        {initialLoading && items.length === 0 ? (
          <div
            aria-busy="true"
            aria-label={t("common.loading")}
            className={cn(
              "grid",
              density === "compact"
                ? "grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3"
                : "grid-cols-[repeat(auto-fill,minmax(248px,1fr))] gap-4",
            )}
          >
            {Array.from({ length: SKELETON_COUNT }, (_, index) => (
              <div key={index} className="aspect-[16/15] animate-pulse rounded-surface bg-fg/[0.045]" />
            ))}
          </div>
        ) : loadError && items.length === 0 ? (
          <div className="flex min-h-[360px] flex-col items-center justify-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-pill bg-danger-soft text-danger">
              <Icon icon={TriangleAlert} className="h-6 w-6" />
            </div>
            <p className="mt-4 text-sm font-medium text-fg-secondary">{t("trash.loadFailed")}</p>
            <button
              type="button"
              onClick={() => void load(true)}
              className="mt-4 flex h-8 items-center gap-2 rounded-control bg-fg/[0.06] px-3 text-xs font-medium text-fg transition-colors hover:bg-fg/[0.1]"
            >
              <Icon icon={RotateCcw} className="h-3.5 w-3.5" />
              {t("trash.refresh")}
            </button>
          </div>
        ) : showEmptyTrash ? (
          <div className="flex min-h-[360px] flex-col items-center justify-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-pill bg-fg/[0.05] text-fg-tertiary">
              <Icon icon={Trash2} className="h-6 w-6" />
            </div>
            <p className="mt-4 text-sm font-medium text-fg-secondary">{t("trash.empty.title")}</p>
          </div>
        ) : showNoResults ? (
          <div className="flex min-h-[360px] flex-col items-center justify-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-pill bg-fg/[0.05] text-fg-tertiary">
              <Icon icon={SearchX} className="h-6 w-6" />
            </div>
            <p className="mt-4 text-sm font-medium text-fg-secondary">{t("archiveSearch.noResults")}</p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setDifficulty("");
              }}
              className="mt-4 h-8 rounded-control bg-fg/[0.06] px-3 text-xs font-medium text-fg transition-colors hover:bg-fg/[0.1]"
            >
              {t("archiveSearch.clearFilters")}
            </button>
          </div>
        ) : (
          visibleItems.map((item) => {
            const exiting = leavingPaths.has(item.originalPath);
            return (
              <div
                key={item.originalPath}
                data-card-slot={item.originalPath}
                data-card-exiting={exiting ? "true" : undefined}
                aria-hidden={exiting || undefined}
                className={cn("absolute top-0 left-0", exiting && "pointer-events-none")}
              >
                <TrashCard
                  item={item}
                  compact={density === "compact"}
                  selected={selectedPaths.has(item.originalPath)}
                  multiSelect={multiSelect}
                  disabled={batchBusy || exiting}
                  searchQuery={query}
                  onToggleSelect={handleToggleSelect}
                  onRestore={handleCardRestore}
                  onDelete={handleCardDelete}
                />
              </div>
            );
          })
        )}
      </div>

      {scrollable && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed bottom-0 left-0 z-[60] h-24 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
          style={{
            transform: `translateX(var(--sidebar-offset, ${SIDEBAR_LAYOUT.collapsed}px))`,
            right: 0,
            background:
              "linear-gradient(to top, var(--bg) 12%, color-mix(in srgb, var(--bg) 70%, transparent) 46%, transparent 100%)",
          }}
        />
      )}

      <TrashDock
        sortBy={sortBy}
        onSortChange={setSortBy}
        density={density}
        onDensityChange={setDensity}
        multiSelect={multiSelect}
        onEnterMultiSelect={() => {
          setSelectedPaths(new Set());
          setMultiSelect(true);
        }}
        onExitMultiSelect={exitMultiSelect}
        isAllSelected={isAllSelected}
        selectedCount={selectedCount}
        visibleCount={selectableVisible.length}
        totalCount={items.length}
        onToggleSelectAll={handleToggleSelectAll}
        onRestoreSelected={handleRestoreSelected}
        onDeleteSelected={handleDeleteSelected}
        onRefresh={() => void load(true)}
        refreshing={refreshing}
        onEmptyTrash={() => setEmptyConfirm(true)}
        busy={batchBusy}
        progress={progress}
      />

      <ConfirmModal
        show={Boolean(deleteTargets?.length)}
        title={deleteTargets?.length === 1 ? t("trash.delete.confirmTitle") : t("trash.batch.deleteTitle")}
        preview={
          deleteTargets?.length === 1
            ? {
                title: deleteTargets[0].name,
                subtitle: `${formatFileSize(deleteTargets[0].fileSize)}${deleteTargets[0].date ? ` · ${deleteTargets[0].date}` : ""}`,
              }
            : null
        }
        message={
          deleteTargets && deleteTargets.length > 1
            ? t("trash.batch.deleteMessage", { count: deleteTargets.length })
            : undefined
        }
        description={t("trash.delete.confirmDescription")}
        type="danger"
        confirmText={t("trash.delete.confirm")}
        cancelText={t("confirmModal.cancel")}
        onConfirm={() => {
          const targets = deleteTargets ?? [];
          setDeleteTargets(null);
          if (targets.length) void executeDelete(targets, targets.length === 1 ? "single" : "batch");
        }}
        onCancel={() => setDeleteTargets(null)}
      />

      <ConfirmModal
        show={emptyConfirm}
        title={t("trash.emptyTrashConfirm.title")}
        message={t("trash.emptyTrashConfirm.message", { count: items.length })}
        description={t("trash.delete.confirmDescription")}
        type="danger"
        confirmText={t("trash.emptyTrashConfirm.confirm")}
        cancelText={t("confirmModal.cancel")}
        onConfirm={() => {
          setEmptyConfirm(false);
          void executeDelete(items, "empty");
        }}
        onCancel={() => setEmptyConfirm(false)}
      />

      <ConfirmModal
        show={Boolean(conflictItems?.length)}
        title={singleConflict ? t("trash.restore.conflictTitle") : t("trash.batch.conflictTitle")}
        preview={
          singleConflict && conflictItems?.[0]
            ? { title: conflictItems[0].name, subtitle: formatFileSize(conflictItems[0].fileSize) }
            : undefined
        }
        message={
          !singleConflict && conflictItems
            ? t("trash.batch.conflictMessage", { count: conflictItems.length })
            : undefined
        }
        description={singleConflict ? t("trash.restore.conflictDescription") : t("trash.batch.conflictDescription")}
        type="warning"
        confirmText={singleConflict ? t("trash.restore.conflictConfirm") : t("trash.batch.overwriteConfirm")}
        cancelText={singleConflict ? t("confirmModal.cancel") : t("trash.batch.keepInTrash")}
        onConfirm={() => {
          const targets = conflictItems ?? [];
          setConflictItems(null);
          if (targets.length) void executeRestore(targets, true);
        }}
        onCancel={() => setConflictItems(null)}
      />
    </div>
  );
}
