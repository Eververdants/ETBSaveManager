/**
 * Shared Nexus state.
 *
 * The mods page and the titlebar search both read from here, so the page grid and
 * the search results can never disagree and the catalog is fetched only once.
 */
import { create } from "zustand";
import nexusService, { type NexusCatalog, type NexusKeyStatus } from "@/services/nexusService";

interface NexusState {
  keyStatus: NexusKeyStatus | null;
  catalog: NexusCatalog | null;
  loading: boolean;
  busy: boolean;
  failed: boolean;
  /** Search text coming from the titlebar; the grid filters on it. */
  query: string;
  /** Selected Nexus tag ("type"); null means every type. */
  tag: string | null;
  initialize: () => Promise<void>;
  refresh: () => Promise<void>;
  saveKey: (key: string) => Promise<NexusKeyStatus>;
  clearKey: () => Promise<void>;
  setQuery: (query: string) => void;
  setTag: (tag: string | null) => void;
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
    const catalog = await nexusService.catalog(true);
    set({ catalog, failed: false });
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
      failed: false,
      loading: false,
    });
  },

  setQuery: (query) => set({ query }),

  setTag: (tag) => set({ tag }),
}));

export default useNexusStore;
