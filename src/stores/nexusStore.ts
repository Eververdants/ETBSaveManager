/**
 * Shared Nexus state.
 *
 * The mods page and the titlebar search both read from here, so the page grid and
 * the search results can never disagree and the catalog is fetched only once.
 */
import { create } from "zustand";
import nexusService, { type NexusCatalog, type NexusKeyStatus } from "@/services/mods/nexusService";
import storageService from "@/services/storageService";
import type { NexusSortMode } from "@/utils/nexus/catalog";

export const NEXUS_FAVORITES_KEY = "modsNexusFavorites";

interface NexusState {
  keyStatus: NexusKeyStatus | null;
  catalog: NexusCatalog | null;
  loading: boolean;
  busy: boolean;
  failed: boolean;
  /** Search text owned by the titlebar on the mods route. */
  query: string;
  /** Selected Nexus tag ("type"); null means every type. */
  tag: string | null;
  sort: NexusSortMode;
  favoritesOnly: boolean;
  favorites: number[];
  initialize: () => Promise<void>;
  refresh: () => Promise<void>;
  saveKey: (key: string) => Promise<NexusKeyStatus>;
  clearKey: () => Promise<void>;
  setQuery: (query: string) => void;
  setTag: (tag: string | null) => void;
  setSort: (sort: NexusSortMode) => void;
  toggleFavoritesOnly: () => void;
  toggleFavorite: (modId: number) => void;
  clearFilters: () => void;
}

function readFavorites(): number[] {
  const raw = storageService.getItem<unknown>(NEXUS_FAVORITES_KEY, []);
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((id): id is number => typeof id === "number" && Number.isFinite(id)))];
}

let initPromise: Promise<void> | null = null;

export const useNexusStore = create<NexusState>((set, get) => ({
  keyStatus: null,
  catalog: null,
  loading: true,
  busy: false,
  failed: false,
  query: "",
  tag: null,
  sort: "downloads",
  favoritesOnly: false,
  favorites: readFavorites(),

  initialize: async () => {
    if (initPromise) return initPromise;
    if (get().catalog && get().keyStatus) return;

    set({ loading: true, failed: false });
    initPromise = (async () => {
      try {
        const [status, catalog] = await Promise.all([
          nexusService.keyStatus().catch(() => null),
          nexusService.catalog(false),
        ]);
        set({ keyStatus: status, catalog, failed: false });
      } catch {
        set({ failed: true });
      } finally {
        set({ loading: false });
        initPromise = null;
      }
    })();
    return initPromise;
  },

  refresh: async () => {
    set({ busy: true });
    try {
      const catalog = await nexusService.catalog(true);
      set({ catalog, failed: false });
    } finally {
      set({ busy: false });
    }
  },

  saveKey: async (key) => {
    const status = await nexusService.saveKey(key);
    set({ keyStatus: status });
    try {
      const catalog = await nexusService.catalog(true);
      set({ catalog, failed: false });
    } catch {
      // The key is already persisted: a failed catalog refresh must not look
      // like a failed save. Drop the stale needs-key marker so the UI moves
      // past the setup form; only report failure when there is no catalog to show.
      set((state) => ({
        catalog: state.catalog ? { ...state.catalog, needs_key: false } : state.catalog,
        failed: !state.catalog,
      }));
    }
    return status;
  },

  clearKey: async () => {
    await nexusService.clearKey();
    initPromise = null;
    set({
      keyStatus: {
        configured: false,
        valid: false,
        key_hint: null,
        user_name: null,
        is_premium: false,
        message: null,
      },
      catalog: null,
      query: "",
      tag: null,
      favoritesOnly: false,
      failed: false,
      loading: false,
    });
  },

  setQuery: (query) => set({ query }),

  setTag: (tag) => set({ tag }),

  setSort: (sort) => set({ sort }),

  toggleFavoritesOnly: () => set((state) => ({ favoritesOnly: !state.favoritesOnly })),

  toggleFavorite: (modId) =>
    set((state) => {
      const favorites = state.favorites.includes(modId)
        ? state.favorites.filter((id) => id !== modId)
        : [...state.favorites, modId];
      storageService.setItem(NEXUS_FAVORITES_KEY, favorites);
      return { favorites };
    }),

  clearFilters: () => set({ query: "", tag: null, favoritesOnly: false }),
}));

export default useNexusStore;
