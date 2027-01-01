/**
 * App-level shared state store (zustand).
 * Single source of truth for: language, developer mode, performance monitor,
 * sidebar/titlebar visibility and sidebar expansion state.
 */
import { create } from "zustand";
import storage from "@/services/storageService";
import { switchLanguage } from "@/i18n/loader";

interface AppState {
  language: string;
  performanceMonitorEnabled: boolean;
  developerModeEnabled: boolean;
  sidebarVisible: boolean;
  titleBarVisible: boolean;
  sidebarExpanded: boolean;
  /** When pinned, the sidebar stays expanded and pushes page content aside. */
  sidebarPinned: boolean;
  setLanguage: (lang: string) => Promise<boolean>;
  setPerformanceMonitor: (enabled: boolean) => void;
  setDeveloperMode: (enabled: boolean) => void;
  toggleSidebar: () => void;
  toggleTitleBar: () => void;
  setSidebarExpanded: (expanded: boolean) => void;
  setSidebarPinned: (pinned: boolean) => void;
}

const savedSidebarPinned = storage.getItem<boolean | null>("sidebarPinned", null) ?? true;

export const useAppStore = create<AppState>((set, get) => ({
  language: (storage.getItem<string>("language") as string) || "zh-CN",
  performanceMonitorEnabled: Boolean(storage.getItem("performanceMonitor") ?? false),
  developerModeEnabled: Boolean(storage.getItem("developerMode", false)),
  sidebarVisible: true,
  titleBarVisible: true,
  sidebarExpanded: savedSidebarPinned,
  sidebarPinned: savedSidebarPinned,

  setLanguage: async (lang) => {
    const ok = await switchLanguage(lang);
    if (!ok) return false;
    storage.setItem("language", lang);
    set({ language: lang });
    return true;
  },

  setPerformanceMonitor: (enabled) => {
    storage.setItem("performanceMonitor", enabled);
    set({ performanceMonitorEnabled: enabled });
  },

  setDeveloperMode: (enabled) => {
    storage.setItem("developerMode", enabled);
    if (!enabled) {
      storage.setItem("performanceMonitor", false);
      set({ developerModeEnabled: false, performanceMonitorEnabled: false });
    } else {
      set({ developerModeEnabled: true });
    }
  },

  toggleSidebar: () => set({ sidebarVisible: !get().sidebarVisible }),
  toggleTitleBar: () => set({ titleBarVisible: !get().titleBarVisible }),
  setSidebarExpanded: (expanded) => set({ sidebarExpanded: expanded }),
  setSidebarPinned: (pinned) => {
    storage.setItem("sidebarPinned", pinned);
    set({ sidebarPinned: pinned, sidebarExpanded: pinned });
  },
}));

export default useAppStore;
