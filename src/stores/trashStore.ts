/**
 * Shared Trash state: the page grid, titlebar search capsule and titlebar stats
 * read the same source so Trash search never leaks into Home or Mods.
 */
import { create } from "zustand";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import type { TrashedArchive } from "@/domain/archive/models";

interface TrashState {
  items: TrashedArchive[];
  loading: boolean;
  refreshing: boolean;
  loadedOnce: boolean;
  loadError: boolean;
  query: string;
  difficulty: string;
  spotlightPath: string | null;
  load: (options?: { silent?: boolean }) => Promise<boolean>;
  setItems: (updater: (items: TrashedArchive[]) => TrashedArchive[]) => void;
  setQuery: (query: string) => void;
  setDifficulty: (difficulty: string) => void;
  resetSearch: () => void;
  spotlight: (path: string | null) => void;
}

let loadSeq = 0;

export const useTrashStore = create<TrashState>((set) => ({
  items: [],
  loading: false,
  refreshing: false,
  loadedOnce: false,
  loadError: false,
  query: "",
  difficulty: "",
  spotlightPath: null,

  load: async ({ silent = false } = {}) => {
    const seq = ++loadSeq;
    set(silent ? { refreshing: true } : { loading: true, loadError: false });
    try {
      const result = await tauriArchiveAdapter.loadTrashedArchives();
      if (seq !== loadSeq) return false;
      if (!result.success) throw new Error(result.error || "load trash failed");
      set({ items: result.data ?? [], loading: false, refreshing: false, loadedOnce: true, loadError: false });
      return true;
    } catch {
      if (seq !== loadSeq) return false;
      set((state) => ({
        loading: false,
        refreshing: false,
        loadedOnce: true,
        loadError: !silent && state.items.length === 0,
      }));
      return false;
    }
  },

  setItems: (updater) => set((state) => ({ items: updater(state.items) })),
  setQuery: (query) => set({ query }),
  setDifficulty: (difficulty) => set({ difficulty }),
  resetSearch: () => set({ query: "", difficulty: "", spotlightPath: null }),
  spotlight: (spotlightPath) => set({ spotlightPath }),
}));

export default useTrashStore;
