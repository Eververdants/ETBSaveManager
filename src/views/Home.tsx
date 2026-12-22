import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useArchiveStore } from "@/stores/archiveStore";
import { useUndoStore } from "@/stores/undoStore";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { invoke } from "@tauri-apps/api/core";
import { useI18n } from "@/i18n/loader";
import { useToast } from "@/hooks/useToast";
import type { ArchiveData } from "@/types";
import { cn } from "@/lib/utils";
import ArchiveCard from "@/components/archive/ArchiveCard";
import ArchiveSearchFilter from "@/components/archive/ArchiveSearchFilter";
import MainsaveWarningBanner from "@/components/archive/MainsaveWarningBanner";
import EmptyState, { ConfirmModal } from "@/components/ui/EmptyState";
import BaseModal from "@/components/ui/BaseModal";
import Icon from "@/components/ui/Icon";

const FILTER_STORAGE_KEY = "archive-list-filters";

interface StoredFilters {
  searchQuery?: string;
  selectedArchiveDifficulty?: string;
  selectedVisibility?: string;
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

  const saved = useMemo(loadFilters, []);
  const [searchQuery, setSearchQuery] = useState(saved.searchQuery ?? "");
  const [archiveDifficulty, setArchiveDifficulty] = useState(saved.selectedArchiveDifficulty ?? "");
  const [visibility, setVisibility] = useState(saved.selectedVisibility ?? "");
  const [showSearch, setShowSearch] = useState(false);

  // Delete state
  const [archiveToDelete, setArchiveToDelete] = useState<ArchiveData | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Multi-select state
  const [multiSelect, setMultiSelect] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [showBatchConfirm, setShowBatchConfirm] = useState(false);
  const [isBatchDeleting, setIsBatchDeleting] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0, name: "" });
  const loadedOnce = useRef(false);
  const togglingRef = useRef<Set<string>>(new Set());

  const hasActiveFilters = Boolean(searchQuery || archiveDifficulty || visibility);

  // Persist filters
  useEffect(() => {
    try {
      sessionStorage.setItem(
        FILTER_STORAGE_KEY,
        JSON.stringify({
          searchQuery,
          selectedArchiveDifficulty: archiveDifficulty,
          selectedVisibility: visibility,
        }),
      );
    } catch {
      /* ignore */
    }
  }, [searchQuery, archiveDifficulty, visibility]);

  // Load archives
  useEffect(() => {
    if (!loadedOnce.current) {
      loadedOnce.current = true;
      void loadArchives({ silent: false });
    } else {
      void loadArchives({ silent: true });
    }
  }, [loadArchives]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return archives.filter((a) => {
      if (q) {
        const hit =
          a.name.toLowerCase().includes(q) ||
          (a.displayName ?? "").toLowerCase().includes(q) ||
          a.currentLevel.toLowerCase().includes(q) ||
          a.archiveDifficulty.toLowerCase().includes(q) ||
          a.actualDifficulty.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (archiveDifficulty && a.archiveDifficulty !== archiveDifficulty) return false;
      if (visibility === "visible" && !a.isVisible) return false;
      if (visibility === "hidden" && a.isVisible) return false;
      return true;
    });
  }, [archives, searchQuery, archiveDifficulty, visibility]);

  const isAllSelected = filtered.length > 0 && filtered.every((a) => selected.has(a.id));

  const clearFilters = useCallback(() => {
    setSearchQuery("");
    setArchiveDifficulty("");
    setVisibility("");
  }, []);

  const refreshList = useCallback(async () => {
    await loadArchives({ silent: true });
    toast.showSuccess(t("archiveSearch.refreshed"));
  }, [loadArchives, toast, t]);

  const openFolder = useCallback(async () => {
    const result = await tauriArchiveAdapter.openSaveGamesFolder();
    if (!result.success) toast.showError(t("archive.actions.openFolderFailed"));
  }, [toast, t]);

  const handleToggleVisibility = useCallback(
    async (archive: ArchiveData) => {
      if (!archive.path) return;
      if (togglingRef.current.has(archive.path)) return;
      togglingRef.current.add(archive.path);

      const original = archives.find((a) => a.path.toLowerCase() === archive.path.toLowerCase())?.isVisible ?? !archive.isVisible;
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

  // FAB + search panel events
  useEffect(() => {
    const onFab = (e: Event) => {
      const action = (e as CustomEvent<{ action: string }>).detail?.action;
      if (action === "search") setShowSearch((v) => !v);
      else if (action === "refresh") void refreshList();
      else if (action === "folder") void openFolder();
      else if (action === "multi-select") enterMultiSelect();
    };
    const onSearchEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ mode?: string }>).detail;
      const mode = detail?.mode || "open";
      if (mode === "toggle") setShowSearch((v) => !v);
      else if (mode === "close") setShowSearch(false);
      else setShowSearch(true);
    };
    window.addEventListener("fab-action", onFab);
    window.addEventListener("open-archive-search", onSearchEvent);
    return () => {
      window.removeEventListener("fab-action", onFab);
      window.removeEventListener("open-archive-search", onSearchEvent);
    };
  }, [refreshList, openFolder, enterMultiSelect]);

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
          toast.showInfo(
            t(e.shiftKey ? "archive.actions.redone" : "archive.actions.undone", { desc }),
          );
        })
        .catch(() => toast.showError(t("archive.actions.undoFailed")));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toast, t]);

  const progressPercent = batchProgress.total ? Math.round((batchProgress.current / batchProgress.total) * 100) : 0;

  return (
    <div className="flex min-h-full flex-col px-6 pt-6 pb-24 lg:px-8">
      {/* Top bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-fg">{t("sidebar.archiveList")}</h1>
          <p className="mt-0.5 text-sm text-fg-secondary">
            {t("archiveSearch.found", { count: filtered.length, total: archives.length })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSearch(true)}
            className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface/70 px-4 py-2 text-sm text-fg-secondary transition hover:bg-surface-hover hover:text-fg"
          >
            <Icon icon={["fas", "search"]} className="text-xs" />
            {t("archiveSearch.searchPlaceholder")}
          </button>
          {!multiSelect && archives.length > 0 && (
            <button
              type="button"
              onClick={enterMultiSelect}
              className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface/70 px-4 py-2 text-sm text-fg-secondary transition hover:bg-surface-hover hover:text-fg"
            >
              <Icon icon={["fas", "list"]} className="text-xs" />
              {t("archiveSearch.multiSelect.batchDelete")}
            </button>
          )}
        </div>
      </div>

      {/* Multi-select toolbar */}
      {multiSelect && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-glass px-4 py-3 backdrop-blur-2xl">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exitMultiSelect}
              className="inline-flex items-center gap-1.5 rounded-pill bg-surface-2 px-3.5 py-1.5 text-xs text-fg transition hover:bg-surface-hover"
            >
              <Icon icon={["fas", "arrow-left"]} className="text-[10px]" />
              {t("archiveSearch.multiSelect.exit")}
            </button>
            <button
              type="button"
              onClick={toggleSelectAll}
              className="inline-flex items-center gap-1.5 rounded-pill bg-surface-2 px-3.5 py-1.5 text-xs text-fg transition hover:bg-surface-hover"
            >
              <Icon icon={["fas", isAllSelected ? "times" : "check-double"]} className="text-[10px]" />
              {isAllSelected ? t("archiveSearch.multiSelect.deselectAll") : t("archiveSearch.multiSelect.selectAll")}
            </button>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-fg-secondary">
              {t("archiveSearch.multiSelect.selected", { count: selected.size, total: archives.length })}
            </span>
            <button
              type="button"
              disabled={selected.size === 0}
              onClick={() => setShowBatchConfirm(true)}
              className="inline-flex items-center gap-1.5 rounded-pill bg-danger px-4 py-1.5 text-xs font-medium text-white transition hover:brightness-95 disabled:opacity-40"
            >
              <Icon icon={["fas", "trash-alt"]} className="text-[10px]" />
              {t("archiveSearch.multiSelect.batchDelete")}
            </button>
          </div>
        </div>
      )}

      {mainsaveStatus && !mainsaveStatus.missing && !mainsaveStatus.readable && (
        <MainsaveWarningBanner error={mainsaveStatus.error} />
      )}

      {loading && !dataLoadComplete ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-24 text-fg-secondary">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-primary" />
          <span className="text-sm">{t("common.loading")}</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-16">
          {archives.length === 0 ? (
            <EmptyState
              variant="welcome"
              icon={["fas", "plus"]}
              title={t("archiveSearch.noArchives")}
              description={t("archiveSearch.createNewArchive")}
              actionIcon={["fas", "plus"]}
              actionText={t("archiveSearch.createArchive")}
              onAction={() => navigate("/select-create-mode")}
            />
          ) : (
            <EmptyState
              icon={["fas", "search"]}
              title={t("archiveSearch.noResults")}
              description={t("archiveSearch.noMatchingArchives")}
              hint={t("archiveSearch.adjustSearchOrClearFilters")}
              actionIcon={["fas", "xmark"]}
              actionText={t("archiveSearch.clearFilters")}
              onAction={clearFilters}
            />
          )}
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-4">
          {filtered.map((archive) => (
            <ArchiveCard
              key={`${archive.id}-${archive.path}`}
              archive={archive}
              selected={selected.has(archive.id)}
              multiSelectMode={multiSelect}
              searchQuery={searchQuery}
              onToggleVisibility={(a) => void handleToggleVisibility(a)}
              onEdit={handleEdit}
              onDelete={setArchiveToDelete}
              onToggleSelect={toggleSelect}
            />
          ))}
        </div>
      )}

      <ArchiveSearchFilter
        open={showSearch && !loading}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        archiveDifficulty={archiveDifficulty}
        onArchiveDifficultyChange={setArchiveDifficulty}
        visibility={visibility}
        onVisibilityChange={setVisibility}
        hasActiveFilters={hasActiveFilters}
        resultCount={filtered.length}
        totalCount={archives.length}
        onClearFilters={clearFilters}
        onClose={() => setShowSearch(false)}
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

// Keep unused import referenced for future quick-create helpers
void invoke;
void cn;
