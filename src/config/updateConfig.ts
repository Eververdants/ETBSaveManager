/**
 * Update configuration
 * Updates are delivered by the Tauri updater plugin. The signed manifest URL
 * and public key are configured in src-tauri/tauri.conf.json.
 */

import type { UpdateSourceConfig } from "@/types/update";

export const UPDATE_SOURCE: UpdateSourceConfig = {
  name: "GitHub",
  releasesUrl: "https://github.com/Eververdants/ETBSaveManager/releases",
};

/**
 * Get detailed information about the current update source
 * @returns {Object} Update source configuration
 */
export function getCurrentUpdateSource(): UpdateSourceConfig {
  return UPDATE_SOURCE;
}
