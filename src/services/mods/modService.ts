/**
 * Game-folder bridge for the Mods page.
 *
 * Mod discovery and browsing live in `nexusService`; this service only covers
 * finding and validating the Escape the Backrooms install.
 */
import { invoke } from "@tauri-apps/api/core";

/** storageService key holding the saved game root path. */
export const GAME_ROOT_KEY = "modsGameRoot";

/** Result of validate_game_path — reason is a stable code for i18n mapping. */
export interface GamePathInfo {
  valid: boolean;
  canonical_root: string | null;
  win64_dir: string | null;
  reason: string;
}

export const modService = {
  /** Validate a selected folder; accepts the root, its parent or an inner dir. */
  validateGamePath(path: string): Promise<GamePathInfo> {
    return invoke("validate_game_path", { path });
  },

  /** Probe Steam libraries for the game install; null when not found. */
  detectGamePath(): Promise<string | null> {
    return invoke("detect_game_path");
  },
};

export default modService;
