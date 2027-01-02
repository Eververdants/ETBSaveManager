/**
 * Theme manager (zustand + Tailwind CSS v4 theme variables).
 *
 * Tailwind color tokens are mapped to the CSS custom properties toggled by
 * `document.documentElement[data-theme]`. Extra themes are lazy-loaded via
 * Vite CSS code splitting.
 */
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import storage from "@/services/storageService";
import { loadTheme, isExtraTheme } from "@/styles/themes/loadTheme";

interface ThemeConfig {
  activeThemeId: string | null;
}

/** Persist the active theme through the Tauri backend. */
async function readActiveThemeId(): Promise<string | null> {
  try {
    const config = await invoke<ThemeConfig>("get_theme_config");
    return config?.activeThemeId || null;
  } catch (error) {
    console.error("Failed to get active theme ID:", error);
    return null;
  }
}

async function persistActiveThemeId(themeId: string): Promise<boolean> {
  try {
    if (!themeId || typeof themeId !== "string") {
      console.error("Invalid theme ID");
      return false;
    }
    await invoke("set_active_theme", { themeId });
    return true;
  } catch (error) {
    console.error("Failed to set active theme:", error);
    return false;
  }
}

export interface PresetTheme {
  id: string;
  name: string;
  type: string;
}

export const PRESET_THEMES: Record<string, PresetTheme> = {
  light: { id: "light", name: "Light", type: "preset" },
  dark: { id: "dark", name: "Dark", type: "preset" },
  ocean: { id: "ocean", name: "Ocean", type: "preset" },
  forest: { id: "forest", name: "Forest", type: "preset" },
  sunset: { id: "sunset", name: "Sunset", type: "preset" },
  lavender: { id: "lavender", name: "Lavender", type: "preset" },
  rose: { id: "rose", name: "Rose", type: "preset" },
  mint: { id: "mint", name: "Mint", type: "preset" },
  peach: { id: "peach", name: "Peach", type: "preset" },
  sky: { id: "sky", name: "Sky", type: "preset" },
};

export const THEME_ORDER = ["light", "dark", "mint", "peach", "sky", "ocean", "forest", "sunset", "lavender", "rose"];

/** Preview swatches for the theme picker. */
export const THEME_COLORS: Record<
  string,
  { bg: string; sidebar: string; header: string; card: string; accent: string }
> = {
  light: { bg: "#F2F0EB", sidebar: "#E8E4E0", header: "#F0ECE8", card: "#F0ECE8", accent: "#8B8178" },
  dark: { bg: "#0a0c10", sidebar: "#13161c", header: "#1c2028", card: "#13161c", accent: "#6b8fa8" },
  ocean: { bg: "#0B1A37", sidebar: "#0E2043", header: "#11264F", card: "#11264F", accent: "#6495ED" },
  forest: { bg: "#0f1a14", sidebar: "#162920", header: "#1e382c", card: "#162920", accent: "#4ade80" },
  sunset: { bg: "#1a1210", sidebar: "#261a16", header: "#33221c", card: "#261a16", accent: "#fb923c" },
  lavender: { bg: "#14101a", sidebar: "#1e1826", header: "#282033", card: "#1e1826", accent: "#a78bfa" },
  rose: { bg: "#1a1215", sidebar: "#261a1f", header: "#33222a", card: "#261a1f", accent: "#fb7185" },
  mint: { bg: "#F2F8F5", sidebar: "#E4F1EB", header: "#E4F1EB", card: "#E4F1EB", accent: "#BADCCD" },
  peach: { bg: "#FDF2EE", sidebar: "#FAE3DA", header: "#FDF2EE", card: "#FAE3DA", accent: "#EA517F" },
  sky: { bg: "#FAFAFB", sidebar: "#F2F2F3", header: "#FAFAFB", card: "#F2F2F3", accent: "#6F94CD" },
};

const DEFAULT_THEME_ID = "light";
const TRANSITION_DURATION = 250;

interface ThemeState {
  currentThemeId: string | null;
  initialized: boolean;
  init: () => Promise<void>;
  setTheme: (themeId: string) => Promise<boolean>;
}

let transitionTimer: ReturnType<typeof setTimeout> | null = null;
let transitionEnabled = false;

function prefersReducedMotion(): boolean {
  return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function setupTransitionStyles(): void {
  if (document.getElementById("theme-transition-styles")) return;
  const style = document.createElement("style");
  style.id = "theme-transition-styles";
  style.textContent = "";
  document.head.appendChild(style);
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  currentThemeId: null,
  initialized: false,

  init: async () => {
    if (get().initialized) return;
    try {
      const domTheme = document.documentElement.getAttribute("data-theme");
      let activeThemeId: string | null = null;
      try {
        activeThemeId = await readActiveThemeId();
      } catch {
        activeThemeId = storage.getItem<string>("theme");
      }
      const themeToApply = activeThemeId || domTheme || DEFAULT_THEME_ID;
      transitionEnabled = false;
      const applied = await get().setTheme(themeToApply);
      if (!applied && themeToApply !== DEFAULT_THEME_ID) {
        // Persisted theme is unknown/removed (old version or corrupt storage):
        // fall back to the default so the DOM always carries data-theme.
        await get().setTheme(DEFAULT_THEME_ID);
      }
      transitionEnabled = true;
      setupTransitionStyles();
      set({ initialized: true });
    } catch (error) {
      console.error("Failed to initialize ThemeManager:", error);
      document.documentElement.setAttribute("data-theme", DEFAULT_THEME_ID);
      set({ currentThemeId: DEFAULT_THEME_ID, initialized: true });
    }
  },

  setTheme: async (themeId: string): Promise<boolean> => {
    if (!themeId || !PRESET_THEMES[themeId]) {
      console.warn(`Theme not found: ${themeId}`);
      return false;
    }
    if (transitionEnabled && !prefersReducedMotion()) {
      document.documentElement.classList.add("theme-transitioning");
    }
    try {
      if (isExtraTheme(themeId)) {
        await loadTheme(themeId);
      }
      document.documentElement.setAttribute("data-theme", themeId);
      set({ currentThemeId: themeId });
      try {
        await persistActiveThemeId(themeId);
      } catch {
        /* browser-only dev */
      }
      storage.setItem("theme", themeId);
      if (transitionEnabled) {
        if (transitionTimer) clearTimeout(transitionTimer);
        transitionTimer = setTimeout(() => {
          document.documentElement.classList.remove("theme-transitioning");
          transitionTimer = null;
        }, TRANSITION_DURATION);
      }
      return true;
    } catch (error) {
      console.error("Failed to set theme:", error);
      document.documentElement.classList.remove("theme-transitioning");
      return false;
    }
  },
}));

export function useTheme(): { currentThemeId: string | null; setTheme: (id: string) => Promise<boolean> } {
  const currentThemeId = useThemeStore((s) => s.currentThemeId);
  const setTheme = useThemeStore((s) => s.setTheme);
  return { currentThemeId, setTheme };
}
