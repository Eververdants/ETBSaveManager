import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useArchiveStore } from "@/stores/archiveStore";
import { useUndoStore } from "@/stores/undoStore";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { useI18n } from "@/i18n/loader";
import { useToast } from "@/hooks/useToast";
import type { ArchiveData } from "@/types";
import ArchiveCard from "@/components/archive/ArchiveCard";
import MainsaveWarningBanner from "@/components/archive/MainsaveWarningBanner";
import FloatingActionButton, {
  type ArchiveGridDensity,
  type ArchiveSortMode,
} from "@/components/feature/FloatingActionButton";
import SidebarGlyph from "@/components/layout/SidebarGlyph";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { Plus } from "lucide-react";
import Icon from "@/components/ui/Icon";
import { useGridFlow } from "@/hooks/useGridFlow";
import { getLevelImage } from "@/utils/levelUtils";
import { cardExitDurationMs } from "@/utils/deleteMotion";
import { cn } from "@/lib/utils";

const FILTER_STORAGE_KEY = "archive-list-filters";

type SortMode = ArchiveSortMode;
type GridDensity = ArchiveGridDensity;

interface StoredFilters {
  selectedArchiveDifficulty?: string;
  selectedVisibility?: string;
  sortBy?: SortMode;
  gridDensity?: GridDensity;
}

function timestampOf(value: string): number {
  const time = Date.parse(value);
  return Number.isNaN(time) ? 0 : time;
}

function loadFilters(): StoredFilters {
  try {
    const raw = sessionStorage.getItem(FILTER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredFilters) : {};
  } catch {
    return {};
  }
}

export default function Home() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();

  const archives = useArchiveStore((s) => s.archives);
  const loading = useArchiveStore((s) => s.loading);
  const dataLoadComplete = useArchiveStore((s) => s.dataLoadComplete);
  const mainsaveStatus = useArchiveStore((s) => s.mainsaveStatus);
  const loadArchives = useArchiveStore((s) => s.load);
  const removeLocal = useArchiveStore((s) => s.removeLocal);
  const restoreLocal = useArchiveStore((s) => s.restoreLocal);
  const updateVisibility = useArchiveStore((s) => s.updateVisibility);
  const archiveDifficulty = useArchiveStore((s) => s.archiveDifficulty);
  const visibility = useArchiveStore((s) => s.visibility);
  const setArchiveDifficulty = useArchiveStore((s) => s.setArchiveDifficulty);
  const setVisibility = useArchiveStore((s) => s.setVisibility);

  const saved = useMemo(() => loadFilters(), []);
  const [sortBy, setSortBy] = useState<SortMode>(
    saved.sortBy === "name" || saved.sortBy === "level" ? saved.sortBy : "recent",
  );
  const [gridDensity, setGridDensity] = useState<GridDensity>(
    saved.gridDensity === "compact" ? "compact" : "comfortable",
  );
  const [refreshing, setRefreshing] = useState(false);

  // Delete state — leavingPaths keeps a confirmed card mounted for its exit
  // transition while siblings already close ranks around it.
  const [archiveToDelete, setArchiveToDelete] = useState<ArchiveData | null>(null);
  const [leavingPaths, setLeavingPaths] = useState<ReadonlySet<string>>(() => new Set());

  // Multi-select state
  const [multiSelect, setMultiSelect] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [showBatchConfirm, setShowBatchConfirm] = useState(false);
  const [isBatchDeleting, setIsBatchDeleting] = useState(false);
  const [isBatchVisibility, setIsBatchVisibility] = useState(false);
  const togglingRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    try {
      sessionStorage.setItem(
        FILTER_STORAGE_KEY,
        JSON.stringify({
          selectedArchiveDifficulty: archiveDifficulty,
          selectedVisibility: visibility,
          sortBy,
          gridDensity,
        }),
      );
    } catch {
      /* ignore */
    }
  }, [archiveDifficulty, visibility, sortBy, gridDensity]);

  // Load archives: if the store already has data, refresh silently so the
  // list stays interactive (replaces the old keep-alive fast path).
  useEffect(() => {
    const state = useArchiveStore.getState();
    if (state.dataLoadComplete && state.archives.length > 0) {
      void loadArchives({ silent: true });
    } else {
      void loadArchives({ silent: false });
    }
  }, [loadArchives]);

  const filtered = useMemo(() => {
    const matched = archives.filter((a) => {
      if (archiveDifficulty && a.archiveDifficulty !== archiveDifficulty) return false;
      if (visibility === "visible" && !a.isVisible) return false;
      if (visibility === "hidden" && a.isVisible) return false;
      return true;
    });

    const byName = (a: ArchiveData, b: ArchiveData) =>
      (a.displayName || a.name).localeCompare(b.displayName || b.name) || a.name.localeCompare(b.name);

    matched.sort((a, b) => {
      if (sortBy === "name") return byName(a, b);
      if (sortBy === "level") {
        const la = t(`LevelName_Display.${a.currentLevel}`, a.currentLevel);
        const lb = t(`LevelName_Display.${b.currentLevel}`, b.currentLevel);
        return la.localeCompare(lb) || timestampOf(b.date) - timestampOf(a.date) || byName(a, b);
      }
      return timestampOf(b.date) - timestampOf(a.date) || byName(a, b);
    });
    return matched;
  }, [archives, archiveDifficulty, visibility, sortBy, t]);

  const isAllSelected = filtered.length > 0 && filtered.every((a) => selected.has(a.id));
  const batchTargetVisible = useMemo(() => {
    const picked = archives.filter((a) => selected.has(a.id));
    return picked.length > 0 && picked.every((a) => !a.isVisible);
  }, [archives, selected]);

  const gridRef = useRef<HTMLDivElement>(null);
  // Cards are placed by a continuous layout model instead of CSS auto-fill, so the
  // sidebar glide can never flip the column count underneath a card's size.
  //
  // Compact's minimum column width is 212, not 190, and that number is load-bearing:
  // the pane is 1168 with the sidebar collapsed and 1000 with it open, so the minimum
  // has to sit in 190.4 < min ≤ 224 for the collapsed pane to fit five columns and the
  // open one four. Below that window the column count never drops and squeezing the
  // pane just squeezes every card — opening the sidebar would shrink the cards while
  // the roomy density grows them.
  useGridFlow(gridRef, [filtered, gridDensity, leavingPaths], {
    minColumnWidth: gridDensity === "compact" ? 212 : 248,
    gap: gridDensity === "compact" ? 12 : 16,
  });

  const clearFilters = useCallback(() => {
    setArchiveDifficulty("");
    setVisibility("");
  }, [setArchiveDifficulty, setVisibility]);

  const refreshList = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const ok = await loadArchives({ silent: true });
      if (ok) toast.showSuccess(t("archiveSearch.refreshed"));
    } finally {
      setRefreshing(false);
    }
  }, [loadArchives, refreshing, toast, t]);

  const openFolder = useCallback(async () => {
    const result = await tauriArchiveAdapter.openSaveGamesFolder();
    if (!result.success) toast.showError(t("archive.actions.openFolderFailed"));
  }, [toast, t]);

  const handleToggleVisibility = useCallback(
    async (archive: ArchiveData) => {
      if (!archive.path) return;
      if (togglingRef.current.has(archive.path)) return;
      togglingRef.current.add(archive.path);

      const storeArchives = useArchiveStore.getState().archives;
      const original =
        storeArchives.find((a) => a.path.toLowerCase() === archive.path.toLowerCase())?.isVisible ?? !archive.isVisible;
      const desired = archive.isVisible;
      updateVisibility(archive.id, desired, archive.path);

      try {
        let result = await tauriArchiveAdapter.toggleArchiveVisibility(archive.path, archive.name, desired);
        if (!result.success || result.data?.isVisible !== desired) {
          result = await tauriArchiveAdapter.toggleArchiveVisibility(archive.path, archive.name, desired);
        }
        const verified = result.success ? result.data?.isVisible : undefined;
        if (verified !== desired) {
          updateVisibility(archive.id, verified ?? original, archive.path);
          throw new Error(result.error || "Toggle verification failed");
        }

        const applyVerified = async (target: boolean): Promise<void> => {
          const r = await tauriArchiveAdapter.toggleArchiveVisibility(archive.path, archive.name, target);
          const v = r.success ? r.data?.isVisible : undefined;
          if (v === target) {
            updateVisibility(archive.id, target, archive.path);
            return;
          }
          // Reflect the backend's verified state (when known) and propagate the
          // failure so undo/redo does not treat a failed step as successful.
          if (v !== undefined) updateVisibility(archive.id, v, archive.path);
          throw new Error(r.error || "Visibility change not applied");
        };
        useUndoStore.getState().pushAction({
          description: `Toggle visibility of "${archive.name}"`,
          undo: async () => {
            await applyVerified(original);
          },
          redo: async () => {
            await applyVerified(desired);
          },
        });
      } catch {
        updateVisibility(archive.id, original, archive.path);
        toast.showError(t("archive.actions.toggleVisibilityFailed"));
      } finally {
        togglingRef.current.delete(archive.path);
      }
    },
    [updateVisibility, toast, t],
  );

  const handleEdit = useCallback(
    (archive: ArchiveData) => {
      navigate(`/edit-archive/${archive.id}`);
    },
    [navigate],
  );

  const setPathsLeaving = useCallback((paths: readonly string[], leaving: boolean) => {
    setLeavingPaths((prev) => {
      const next = new Set(prev);
      for (const path of paths) {
        if (leaving) next.add(path);
        else next.delete(path);
      }
      return next;
    });
  }, []);

  const handleDeleteRequest = useCallback(
    (archive: ArchiveData) => {
      if (!isBatchDeleting) setArchiveToDelete(archive);
    },
    [isBatchDeleting],
  );

  const confirmDelete = useCallback(async () => {
    if (!archiveToDelete) return;
    const archive = archiveToDelete;
    // Close the sheet first; the card exit and sibling reflow start in the same frame.
    setArchiveToDelete(null);
    if (!archive.path) {
      toast.showError(t("archive.actions.deleteFailed"));
      return;
    }

    const path = archive.path;
    const startedAt = performance.now();
    setPathsLeaving([path], true);
    try {
      const result = await tauriArchiveAdapter.softDeleteArchive(path);
      if (!result.success) throw new Error(result.error || "delete failed");

      // Never pull the DOM node out mid-fade: finish the exit curve first.
      const waitMs = Math.max(0, cardExitDurationMs() - (performance.now() - startedAt));
      if (waitMs > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, waitMs));

      const removed = removeLocal(archive);
      setPathsLeaving([path], false);
      if (removed) {
        const id = useUndoStore.getState().pushAction({
          description: `Delete archive "${archive.name}"`,
          undo: async () => {
            const result = await tauriArchiveAdapter.restoreArchive(archive.path);
            if (!result.success) throw new Error(result.error || "restore failed");
            restoreLocal(removed);
          },
          redo: async () => {
            const result = await tauriArchiveAdapter.softDeleteArchive(archive.path);
            if (!result.success) throw new Error(result.error || "delete failed");
            removeLocal(removed);
          },
        });
        toast.showSuccess(t("archive.actions.deleteSuccess", { name: archive.name }), {
          actions: [
            {
              text: t("archive.actions.undo"),
              onClick: () => {
                void useUndoStore
                  .getState()
                  .undoById(id)
                  .catch(() => toast.showError(t("archive.actions.undoFailed")));
              },
            },
          ],
        });
      }
    } catch {
      // Unflagging turns exitProgress back toward 0 — the card glides home instead
      // of reappearing out of nowhere.
      setPathsLeaving([path], false);
      toast.showError(t("archive.actions.deleteFailed"));
    }
  }, [archiveToDelete, setPathsLeaving, removeLocal, restoreLocal, toast, t]);

  // Multi-select actions
  const enterMultiSelect = useCallback(() => {
    setMultiSelect(true);
    setSelected(new Set());
  }, []);

  const exitMultiSelect = useCallback(() => {
    setMultiSelect(false);
    setSelected(new Set());
  }, []);

  const toggleSelect = useCallback(
    (id: number) => {
      if (isBatchDeleting) return;
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [isBatchDeleting],
  );

  const toggleSelectAll = useCallback(() => {
    if (isBatchDeleting) return;
    setSelected(isAllSelected ? new Set() : new Set(filtered.map((a) => a.id)));
  }, [isAllSelected, filtered, isBatchDeleting]);

  const confirmBatchDelete = useCallback(async () => {
    if (selected.size === 0 || isBatchDeleting) return;
    const targets = archives.filter((a) => selected.has(a.id));
    const targetPaths = targets.map((a) => a.path).filter((p): p is string => Boolean(p));
    setShowBatchConfirm(false);
    setIsBatchDeleting(true);
    setPathsLeaving(targetPaths, true);

    const startedAt = performance.now();
    let success = 0;
    let failed = 0;
    const succeeded: ArchiveData[] = [];
    for (const archive of targets) {
      try {
        if (!archive.path) throw new Error("no path");
        const result = await tauriArchiveAdapter.softDeleteArchive(archive.path);
        if (!result.success) throw new Error(result.error);
        succeeded.push(archive);
        success++;
      } catch {
        failed++;
        // Return only the card that failed; the rest finish leaving.
        if (archive.path) setPathsLeaving([archive.path], false);
      }
    }

    const waitMs = Math.max(0, cardExitDurationMs() - (performance.now() - startedAt));
    if (waitMs > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, waitMs));

    // Snapshot what removeLocal() returns BEFORE it runs: undo must restore the
    // exact ArchiveData that was taken out of the list.
    const removedPairs = succeeded.map((archive) => ({ archive, removed: removeLocal(archive) }));
    setPathsLeaving(targetPaths, false);
    setIsBatchDeleting(false);
    exitMultiSelect();

    const removedCount = removedPairs.filter((pair) => pair.removed !== null).length;
    const undoId =
      removedCount > 0
        ? useUndoStore.getState().pushAction({
            description: `Delete ${removedCount} archive${removedCount === 1 ? "" : "s"}`,
            undo: async () => {
              for (const { removed } of removedPairs) {
                if (!removed) continue;
                const result = await tauriArchiveAdapter.restoreArchive(removed.path);
                if (!result.success) throw new Error(result.error || "restore failed");
                restoreLocal(removed);
              }
            },
            redo: async () => {
              for (const { removed } of removedPairs) {
                if (!removed) continue;
                const result = await tauriArchiveAdapter.softDeleteArchive(removed.path);
                if (!result.success) throw new Error(result.error || "delete failed");
                removeLocal(removed);
              }
            },
          })
        : null;
    const undoAction = undoId
      ? [
          {
            text: t("archive.actions.undo"),
            onClick: () => {
              void useUndoStore
                .getState()
                .undoById(undoId)
                .catch(() => toast.showError(t("archive.actions.undoFailed")));
            },
          },
        ]
      : undefined;

    if (failed === 0) {
      toast.showSuccess(t("archive.actions.batchDeleteSuccess", { count: success }), { actions: undoAction });
    } else {
      toast.showError(t("archive.actions.batchDeleteComplete", { success, failed }), { actions: undoAction });
    }
  }, [
    archives,
    selected,
    isBatchDeleting,
    setPathsLeaving,
    removeLocal,
    restoreLocal,
    toast,
    t,
    exitMultiSelect,
  ]);

  const handleBatchVisibility = useCallback(async () => {
    if (selected.size === 0 || isBatchVisibility) return;
    const target = batchTargetVisible;
    const targets = archives.filter((a) => selected.has(a.id));
    setIsBatchVisibility(true);
    let failed = 0;
    for (const archive of targets) {
      if (!archive.path) {
        failed++;
        continue;
      }
      try {
        const result = await tauriArchiveAdapter.toggleArchiveVisibility(archive.path, archive.name, target);
        const verified = result.success ? result.data?.isVisible : undefined;
        if (verified === target) updateVisibility(archive.id, target, archive.path);
        else failed++;
      } catch {
        failed++;
      }
    }
    setIsBatchVisibility(false);
    exitMultiSelect();
    if (failed > 0) toast.showError(t("archive.actions.toggleVisibilityFailed"));
  }, [selected, isBatchVisibility, batchTargetVisible, archives, updateVisibility, exitMultiSelect, toast, t]);

  // Escape exits selection mode when no confirmation sheet is open.
  useEffect(() => {
    if (!multiSelect || showBatchConfirm || archiveToDelete || isBatchDeleting || isBatchVisibility) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") exitMultiSelect();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [multiSelect, showBatchConfirm, archiveToDelete, isBatchDeleting, isBatchVisibility, exitMultiSelect]);

  // Undo/redo shortcuts while on Home
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || key !== "z") return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      e.preventDefault();
      const store = useUndoStore.getState();
      const run = e.shiftKey ? store.redo : store.undo;
      void run()
        .then((desc) => {
          if (!desc) return;
          toast.showInfo(t(e.shiftKey ? "archive.actions.redone" : "archive.actions.undone", { desc }));
        })
        .catch(() => toast.showError(t("archive.actions.undoFailed")));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toast, t]);

  const rootRef = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);

  useEffect(() => {
    const el = rootRef.current;
    const scroller = el?.closest("main");
    if (!scroller) return;
    const check = () => setScrollable(scroller.scrollHeight - scroller.clientHeight > 8);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(scroller);
    if (el) ro.observe(el);
    return () => ro.disconnect();
  }, [filtered.length, gridDensity]);

  // Skeleton only. The live grid is positioned by useGridFlow, which arrives at the
  // same resting geometry from its own model; this keeps the placeholder from
  // jumping when the first cards mount.
  const gridClassName =
    gridDensity === "compact"
      ? "relative grid grid-cols-[repeat(auto-fill,minmax(212px,1fr))] gap-3"
      : "relative grid grid-cols-[repeat(auto-fill,minmax(248px,1fr))] gap-4";

  const loadingCards = loading && !dataLoadComplete;
  const hasCards = !loadingCards && filtered.length > 0;

  return (
    <div ref={rootRef} className="flex min-h-full flex-col px-6 pt-6 pb-24">
      {mainsaveStatus && !mainsaveStatus.missing && !mainsaveStatus.readable && (
        <MainsaveWarningBanner error={mainsaveStatus.error} />
      )}

      {/* One permanent host for the grid: cards are absolutely positioned inside it
          by useGridFlow, and it also owns the loading and empty states so the hook
          always has a container to measure — a ref that only exists in the "has
          cards" branch would leave the grid uninitialised on first paint.
          `flex-1` only while it has no cards: as a flex item its `flex-basis: 0%`
          would override the pixel height the hook writes, which is what makes the
          list scroll. */}
      <div ref={gridRef} className={cn("relative", !hasCards && "flex-1")}>
        {loadingCards ? (
          <div className={gridClassName} aria-busy="true" aria-label={t("common.loading")}>
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className="aspect-[16/10] rounded-surface bg-fg/[0.045] ring-1 ring-fg/[0.05]" />
            ))}
          </div>
        ) : !hasCards ? (
          <div className="flex h-full items-center justify-center py-24">
            <div className="flex flex-col items-center text-center">
              <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-fg/[0.05] text-fg-tertiary ring-1 ring-fg/[0.05]">
                <SidebarGlyph name="archives" strokeWidth={1.6} className="h-5 w-5" />
              </span>
              <p className="text-[14px] font-semibold text-fg">
                {t(archives.length === 0 ? "archiveSearch.emptyTitle" : "archiveSearch.noResults")}
              </p>
              <button
                type="button"
                onClick={archives.length === 0 ? () => navigate("/select-create-mode") : clearFilters}
                className={cn(
                  "mt-4 inline-flex h-9 items-center gap-2 rounded-control px-4 text-[12.5px] font-medium transition-[background-color,color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98]",
                  archives.length === 0
                    ? "bg-primary text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)] hover:bg-primary-hover"
                    : "bg-fg/[0.06] text-fg hover:bg-fg/[0.1]",
                )}
              >
                {archives.length === 0 && <Icon icon={Plus} className="h-3.5 w-3.5" strokeWidth={2} />}
                {t(archives.length === 0 ? "archiveSearch.createArchive" : "archiveSearch.clearFilters")}
              </button>
            </div>
          </div>
        ) : (
          filtered.map((archive) => {
            const exiting = leavingPaths.has(archive.path);
            return (
              <div
                key={`${archive.id}-${archive.path}`}
                data-card-slot={archive.path}
                data-card-exiting={exiting ? "true" : undefined}
                aria-hidden={exiting || undefined}
                className={cn("absolute top-0 left-0", exiting && "pointer-events-none")}
              >
                <ArchiveCard
                  archive={archive}
                  selected={selected.has(archive.id)}
                  multiSelectMode={multiSelect}
                  onToggleVisibility={handleToggleVisibility}
                  onEdit={handleEdit}
                  onDelete={handleDeleteRequest}
                  onToggleSelect={toggleSelect}
                />
              </div>
            );
          })
        )}
      </div>

      {/* Soft bottom scroll-edge fade — only shown when content actually scrolls. */}
      <div
        aria-hidden="true"
        style={{
          // Driven by the chrome's CSS variable instead of a store subscription:
          // toggling the sidebar no longer re-renders this whole route.
          transform: "translateX(var(--sidebar-offset, 0px))",
          background:
            "linear-gradient(to top, var(--bg) 12%, color-mix(in srgb, var(--bg) 70%, transparent) 46%, transparent 100%)",
        }}
        className={cn(
          "pointer-events-none fixed bottom-0 left-0 z-[60] h-24 w-full transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
          scrollable ? "opacity-100" : "opacity-0",
        )}
      />

      <FloatingActionButton
        sortBy={sortBy}
        onSortChange={setSortBy}
        gridDensity={gridDensity}
        onGridDensityChange={setGridDensity}
        multiSelect={multiSelect}
        isAllSelected={isAllSelected}
        selectedCount={selected.size}
        batchTargetVisible={batchTargetVisible}
        onToggleMultiSelect={multiSelect ? exitMultiSelect : enterMultiSelect}
        onExitMultiSelect={exitMultiSelect}
        onToggleSelectAll={toggleSelectAll}
        onBatchVisibility={() => void handleBatchVisibility()}
        onBatchDelete={() => setShowBatchConfirm(true)}
        onRefresh={() => void refreshList()}
        refreshing={refreshing}
        batchOperating={isBatchDeleting || isBatchVisibility}
        onOpenFolder={() => void openFolder()}
      />

      <ConfirmModal
        show={Boolean(archiveToDelete)}
        title={t("confirmModal.deleteArchiveTitle")}
        preview={
          archiveToDelete
            ? {
                title: archiveToDelete.displayName || archiveToDelete.name,
                subtitle: t(`LevelName_Display.${archiveToDelete.currentLevel}`, archiveToDelete.currentLevel),
                image: getLevelImage(archiveToDelete.currentLevel),
              }
            : null
        }
        type="danger"
        confirmText={t("confirmModal.moveToTrash")}
        cancelText={t("confirmModal.cancel")}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setArchiveToDelete(null)}
      />

      <ConfirmModal
        show={showBatchConfirm}
        title={t("confirmModal.batchDeleteTitle")}
        message={t("confirmModal.selectedCount", { count: selected.size })}
        type="danger"
        confirmText={t("confirmModal.moveToTrash")}
        cancelText={t("confirmModal.cancel")}
        onConfirm={() => void confirmBatchDelete()}
        onCancel={() => setShowBatchConfirm(false)}
      />
    </div>
  );
}
