import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useArchiveStore } from "@/stores/archiveStore";
import { useAppStore } from "@/stores/appStore";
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
import { SIDEBAR_LAYOUT } from "@/components/layout/chromeLayout";
import { ConfirmModal } from "@/components/ui/EmptyState";
import BaseModal from "@/components/ui/BaseModal";
import Icon from "@/components/ui/Icon";
import { useFlipLayout } from "@/hooks/useFlipLayout";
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

function ChipCloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      className="h-3 w-3"
      aria-hidden="true"
    >
      <path d="m7 7 10 10M17 7 7 17" />
    </svg>
  );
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

  const saved = useMemo(() => loadFilters(), []);
  const [archiveDifficulty, setArchiveDifficulty] = useState(saved.selectedArchiveDifficulty ?? "");
  const [visibility, setVisibility] = useState(saved.selectedVisibility ?? "");
  const [sortBy, setSortBy] = useState<SortMode>(
    saved.sortBy === "name" || saved.sortBy === "level" ? saved.sortBy : "recent",
  );
  const [gridDensity, setGridDensity] = useState<GridDensity>(
    saved.gridDensity === "compact" ? "compact" : "comfortable",
  );
  const [refreshing, setRefreshing] = useState(false);

  // Delete state
  const [archiveToDelete, setArchiveToDelete] = useState<ArchiveData | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Multi-select state
  const [multiSelect, setMultiSelect] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [showBatchConfirm, setShowBatchConfirm] = useState(false);
  const [isBatchDeleting, setIsBatchDeleting] = useState(false);
  const [isBatchVisibility, setIsBatchVisibility] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0, name: "" });
  const togglingRef = useRef<Set<string>>(new Set());

  const hasActiveFilters = Boolean(archiveDifficulty || visibility);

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
  useFlipLayout(gridRef, [filtered]);

  const clearFilters = useCallback(() => {
    setArchiveDifficulty("");
    setVisibility("");
  }, []);

  const refreshList = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await loadArchives({ silent: true });
      toast.showSuccess(t("archiveSearch.refreshed"));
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

      const original =
        archives.find((a) => a.path.toLowerCase() === archive.path.toLowerCase())?.isVisible ?? !archive.isVisible;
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

        const applyVerified = async (target: boolean): Promise<boolean> => {
          const r = await tauriArchiveAdapter.toggleArchiveVisibility(archive.path, archive.name, target);
          const v = r.success ? r.data?.isVisible : undefined;
          updateVisibility(archive.id, v ?? target, archive.path);
          if (v !== target) throw new Error(r.error || "Visibility change not applied");
          return v === true;
        };
        useUndoStore.getState().pushAction({
          description: `Toggle visibility of "${archive.name}"`,
          undo: async () => {
            try {
              await applyVerified(original);
            } catch {
              toast.showError(t("archive.actions.toggleVisibilityFailed"));
            }
          },
          redo: async () => {
            try {
              await applyVerified(desired);
            } catch {
              toast.showError(t("archive.actions.toggleVisibilityFailed"));
            }
          },
        });
      } catch {
        updateVisibility(archive.id, original, archive.path);
        toast.showError(t("archive.actions.toggleVisibilityFailed"));
      } finally {
        togglingRef.current.delete(archive.path);
      }
    },
    [archives, updateVisibility, toast, t],
  );

  const handleEdit = useCallback(
    (archive: ArchiveData) => {
      navigate(`/edit-archive/${archive.id}`);
    },
    [navigate],
  );

  const confirmDelete = useCallback(async () => {
    if (!archiveToDelete) return;
    const archive = archiveToDelete;
    if (!archive.path) {
      toast.showError(t("archive.actions.deleteFailed"));
      return;
    }
    setIsDeleting(true);
    try {
      const result = await tauriArchiveAdapter.softDeleteArchive(archive.path);
      if (!result.success) throw new Error(result.error || "delete failed");
      const removed = removeLocal(archive);
      if (removed) {
        const id = useUndoStore.getState().pushAction({
          description: `Delete archive "${archive.name}"`,
          undo: async () => {
            await tauriArchiveAdapter.restoreArchive(archive.path);
            restoreLocal(removed);
          },
          redo: async () => {
            await tauriArchiveAdapter.softDeleteArchive(archive.path);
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
      setArchiveToDelete(null);
    } catch {
      toast.showError(t("archive.actions.deleteFailed"));
    } finally {
      setIsDeleting(false);
    }
  }, [archiveToDelete, removeLocal, restoreLocal, toast, t]);

  // Multi-select actions
  const enterMultiSelect = useCallback(() => {
    setMultiSelect(true);
    setSelected(new Set());
  }, []);

  const exitMultiSelect = useCallback(() => {
    setMultiSelect(false);
    setSelected(new Set());
  }, []);

  const toggleSelect = useCallback((id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelected(isAllSelected ? new Set() : new Set(filtered.map((a) => a.id)));
  }, [isAllSelected, filtered]);

  const confirmBatchDelete = useCallback(async () => {
    if (selected.size === 0) return;
    setIsBatchDeleting(true);
    const targets = archives.filter((a) => selected.has(a.id));
    let success = 0;
    let failed = 0;
    for (let i = 0; i < targets.length; i++) {
      const archive = targets[i];
      setBatchProgress({ current: i + 1, total: targets.length, name: archive.name });
      try {
        if (!archive.path) throw new Error("no path");
        const result = await tauriArchiveAdapter.softDeleteArchive(archive.path);
        if (!result.success) throw new Error(result.error);
        removeLocal(archive);
        success++;
      } catch {
        failed++;
      }
    }
    setIsBatchDeleting(false);
    setShowBatchConfirm(false);
    exitMultiSelect();
    if (failed === 0) {
      toast.showSuccess(t("archive.actions.batchDeleteSuccess", { count: success }));
    } else {
      toast.showError(t("archive.actions.batchDeleteComplete", { success, failed }));
    }
  }, [archives, selected, removeLocal, toast, t, exitMultiSelect]);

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

  const progressPercent = batchProgress.total ? Math.round((batchProgress.current / batchProgress.total) * 100) : 0;

  const sidebarVisible = useAppStore((s) => s.sidebarVisible);
  const sidebarPinned = useAppStore((s) => s.sidebarPinned);
  const sidebarOffset = sidebarVisible ? (sidebarPinned ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed) : 0;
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

  const gridClassName =
    gridDensity === "compact"
      ? "relative grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3"
      : "relative grid grid-cols-[repeat(auto-fill,minmax(248px,1fr))] gap-4 sm:gap-5";

  return (
    <div ref={rootRef} className="flex min-h-full flex-col px-5 pt-5 pb-24 sm:px-6 lg:px-7">
      {/* Active facet context appears only when needed; otherwise the canvas belongs to the cards. */}
      {hasActiveFilters && (
        <div className="mb-4 flex flex-wrap items-center gap-2 px-0.5">
          <span
            title={t("archiveSearch.found", { count: filtered.length, total: archives.length })}
            className="mr-1 text-[11.5px] font-medium tabular-nums text-fg-tertiary"
          >
            <span className="font-semibold text-fg-secondary">{filtered.length}</span>
            <span className="mx-1 text-fg-disabled">/</span>
            {archives.length}
          </span>
          {archiveDifficulty && (
            <button
              type="button"
              onClick={() => setArchiveDifficulty("")}
              title={t("archiveSearch.clearFilters")}
              className="inline-flex h-7 items-center gap-2 rounded-[10px] bg-elevated pr-2.5 pl-3 text-[11.5px] font-medium text-fg-secondary shadow-[0_1px_4px_rgba(0,0,0,0.05)] ring-1 ring-fg/[0.08] transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:text-fg"
            >
              <span>{t(`createArchive.difficultyLevels.${archiveDifficulty}`)}</span>
              <ChipCloseIcon />
            </button>
          )}
          {visibility && (
            <button
              type="button"
              onClick={() => setVisibility("")}
              title={t("archiveSearch.clearFilters")}
              className="inline-flex h-7 items-center gap-2 rounded-[10px] bg-elevated pr-2.5 pl-3 text-[11.5px] font-medium text-fg-secondary shadow-[0_1px_4px_rgba(0,0,0,0.05)] ring-1 ring-fg/[0.08] transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:text-fg"
            >
              <span>{t(visibility === "visible" ? "archiveSearch.visible" : "archiveSearch.hidden")}</span>
              <ChipCloseIcon />
            </button>
          )}
        </div>
      )}

      {mainsaveStatus && !mainsaveStatus.missing && !mainsaveStatus.readable && (
        <MainsaveWarningBanner error={mainsaveStatus.error} />
      )}

      {loading && !dataLoadComplete ? (
        <div className={gridClassName} aria-busy="true" aria-label={t("common.loading")}>
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="aspect-[16/10] rounded-[16px] bg-fg/[0.045] ring-1 ring-fg/[0.05]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-20">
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
                "mt-4 inline-flex h-9 items-center gap-2 rounded-[10px] px-3.5 text-[12.5px] font-medium transition-[background-color,color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98]",
                archives.length === 0
                  ? "bg-primary text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)] hover:bg-primary-hover"
                  : "bg-fg/[0.06] text-fg hover:bg-fg/[0.1]",
              )}
            >
              {archives.length === 0 && (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                </svg>
              )}
              {t(archives.length === 0 ? "archiveSearch.createArchive" : "archiveSearch.clearFilters")}
            </button>
          </div>
        </div>
      ) : (
        <div ref={gridRef} className={gridClassName}>
          {filtered.map((archive) => (
            <ArchiveCard
              key={`${archive.id}-${archive.path}`}
              archive={archive}
              selected={selected.has(archive.id)}
              multiSelectMode={multiSelect}
              onToggleVisibility={handleToggleVisibility}
              onEdit={handleEdit}
              onDelete={setArchiveToDelete}
              onToggleSelect={toggleSelect}
            />
          ))}
        </div>
      )}

      {/* Soft bottom scroll-edge fade — only shown when content actually scrolls. */}
      <div
        aria-hidden="true"
        style={{
          left: sidebarOffset,
          background:
            "linear-gradient(to top, var(--bg) 12%, color-mix(in srgb, var(--bg) 70%, transparent) 46%, transparent 100%)",
        }}
        className={cn(
          "pointer-events-none fixed right-0 bottom-0 z-[60] h-[76px] transition-[opacity,left] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
          scrollable ? "opacity-100" : "opacity-0",
        )}
      />

      <FloatingActionButton
        sortBy={sortBy}
        onSortChange={setSortBy}
        gridDensity={gridDensity}
        onGridDensityChange={setGridDensity}
        archiveDifficulty={archiveDifficulty}
        onArchiveDifficultyChange={setArchiveDifficulty}
        visibility={visibility}
        onVisibilityChange={setVisibility}
        onClearFilters={clearFilters}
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
        message={t("confirmModal.deleteArchiveMessage", { name: archiveToDelete?.name ?? "" })}
        description={t("confirmModal.deleteArchiveDescription")}
        type="danger"
        confirmText={t("confirmModal.confirm")}
        cancelText={t("confirmModal.cancel")}
        loading={isDeleting}
        archiveDetails={archiveToDelete}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setArchiveToDelete(null)}
      />

      <ConfirmModal
        show={showBatchConfirm}
        title={t("confirmModal.batchDeleteTitle")}
        message={t("confirmModal.batchDeleteMessage", { count: selected.size })}
        description={t("confirmModal.batchDeleteDescription")}
        type="danger"
        confirmText={t("confirmModal.confirm")}
        cancelText={t("confirmModal.cancel")}
        loading={isBatchDeleting}
        onConfirm={() => void confirmBatchDelete()}
        onCancel={() => setShowBatchConfirm(false)}
      />

      <BaseModal visible={isBatchDeleting && !showBatchConfirm} dismissable={false} showClose={false} maxWidth="380px">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-pill bg-danger-soft text-danger">
            <Icon icon={["fas", "trash-alt"]} />
          </div>
          <h3 className="font-semibold">{t("confirmModal.batchDeleteProgressTitle")}</h3>
          <div className="h-2 w-full overflow-hidden rounded-pill bg-surface-2">
            <div
              className="h-full rounded-pill bg-primary transition-all duration-200"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="flex w-full justify-between text-xs text-fg-secondary">
            <span>
              {batchProgress.current} / {batchProgress.total}
            </span>
            <span>{progressPercent}%</span>
          </div>
          <p className="truncate text-xs text-fg-tertiary">
            {t("archiveSearch.multiSelect.deleting")}: {batchProgress.name}
          </p>
        </div>
      </BaseModal>
    </div>
  );
}
