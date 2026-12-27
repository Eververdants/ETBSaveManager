/**
 * Nexus Mods bridge.
 *
 * The catalog is fetched by the Rust side (2 GraphQL requests for the whole
 * Escape the Backrooms library) and cached on disk for 24h, so the UI can
 * search and sort locally without spending API quota.
 */
import { invoke } from "@tauri-apps/api/core";
import { extractModErrorMessage } from "@/utils/modsUi";

export interface NexusMod {
  mod_id: number;
  name: string;
  author: string | null;
  version: string | null;
  summary: string | null;
  downloads: number;
  endorsements: number;
  created_at: string | null;
  updated_at: string | null;
  updated_ts: number;
  cover_url: string | null;
  category: string | null;
  /** Nexus tags; for ETB they carry the real type (Gameplay, User Interface, Translation…). */
  tags: string[];
  direct_download: boolean;
  page_url: string;
}

export interface NexusQuota {
  daily_limit: number | null;
  daily_remaining: number | null;
  hourly_limit: number | null;
  hourly_remaining: number | null;
  daily_reset: string | null;
}

export interface NexusCatalog {
  mods: NexusMod[];
  total: number;
  fetched_at: number;
  cached: boolean;
  throttled: boolean;
  needs_key: boolean;
  stale: boolean;
  requests_today: number;
  quota: NexusQuota | null;
  game_url: string;
}

export interface NexusKeyStatus {
  configured: boolean;
  valid: boolean;
  key_hint: string | null;
  user_name: string | null;
  is_premium: boolean;
  message: string | null;
}

export interface NexusRequirement {
  mod_id: number;
  name: string;
  external: boolean;
  url: string | null;
}

export interface NexusFileEntry {
  /** Numeric file id used by the download endpoints. */
  file_id: number;
  name: string;
  version: string;
  category: string;
  /** KB, as the API reports it. */
  size_kb: number;
  uploaded_ts: number;
  downloads: number;
}

/** Everything the mod page needs; one backend request, cached per mod for 24h. */
export interface NexusModDetail {
  mod_id: number;
  name: string;
  author: string | null;
  version: string | null;
  summary: string | null;
  /** Raw Nexus BBCode. */
  description: string;
  file_size_kb: number | null;
  status: string | null;
  downloads: number;
  endorsements: number;
  created_at: string | null;
  updated_at: string | null;
  updated_ts: number;
  cover_url: string | null;
  category: string | null;
  tags: string[];
  requirements: NexusRequirement[];
  files: NexusFileEntry[];
  page_url: string;
  /** Author opted into direct downloads, so free accounts can use the API too. */
  direct_download: boolean;
  cached: boolean;
}

export interface NexusDownloadRequest {
  mod_id: number;
  file_id: number;
  mod_name: string;
  file_name?: string;
  /** Present when the download came from a website-issued `nxm://` link. */
  key?: string;
  expires?: number;
}

export type NexusDownloadState = "downloading" | "completed" | "failed" | "cancelled";

export interface NexusDownloadUpdate {
  id: string;
  mod_id: number;
  mod_name: string;
  file_id: number;
  file_name: string;
  received: number;
  total: number;
  state: NexusDownloadState;
  path: string | null;
  error: string | null;
}

export const nexusService = {
  keyStatus(): Promise<NexusKeyStatus> {
    return invoke("nexus_key_status");
  },

  saveKey(apiKey: string): Promise<NexusKeyStatus> {
    return invoke("nexus_save_key", { apiKey });
  },

  clearKey(): Promise<void> {
    return invoke("nexus_clear_key");
  },

  /** force=true asks for a refresh; the backend enforces the 60s cooldown. */
  catalog(force = false): Promise<NexusCatalog> {
    return invoke("nexus_catalog", { force });
  },

  /** Long description, file list and dependencies for one mod (cached 24h). */
  modDetail(modId: number): Promise<NexusModDetail> {
    return invoke("nexus_mod_detail", { modId });
  },
};

export const nexusDownloads = {
  /** Start an API download (premium, author-enabled direct, or nxm key). */
  start(request: NexusDownloadRequest): Promise<string> {
    return invoke("nexus_download_file", { request });
  },

  cancel(id: string): Promise<void> {
    return invoke("nexus_cancel_download", { id });
  },

  /** Open the Nexus files page inside an in-app WebView window. */
  openWindow(url: string, modId: number, modName: string, fileId?: number): Promise<void> {
    return invoke("nexus_open_download_window", { url, modId, modName, fileId });
  },

  dir(): Promise<string> {
    return invoke("nexus_downloads_dir");
  },
};

/** Map backend codes to readable, localized copy. */
export function resolveNexusError(err: unknown, t: (key: string, params?: Record<string, unknown>) => string): string {
  const raw = extractModErrorMessage(err);
  if (raw.includes("nexus-quota-low")) return t("mods.nexus.quotaLow");
  if (raw.includes("nexus-invalid-key")) return t("mods.nexus.invalidKey");
  if (raw.includes("nexus-offline")) return t("mods.nexus.offline");
  if (raw.includes("nexus-premium-required")) return t("mods.nexus.download.premiumRequired");
  if (raw.includes("nexus-download-key-rejected")) return t("mods.nexus.download.keyRejected");
  if (raw.includes("nexus-download-key-expired")) return t("mods.nexus.download.keyExpired");
  if (raw.includes("nexus-download-key-invalid")) return t("mods.nexus.download.keyRejected");
  if (raw.includes("nexus-download-file-missing")) return t("mods.nexus.download.fileMissing");
  if (raw.includes("nexus-download-wrong-game")) return t("mods.nexus.download.wrongGame");
  if (raw.includes("nexus-download")) return t("mods.nexus.download.failed");
  return t("mods.nexus.error");
}

export default nexusService;
