import { check as checkUpdater, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";
import { getCurrentUpdateSource } from "@/config/updateConfig";
import { APP_VERSION } from "@/config/version";
import storage from "./storageService";
import type { UpdateDownloadProgress, UpdateInfo } from "@/types/update";

// Version information — sourced from package.json via @/config/version so it
// can never drift out of sync with the app build.
const CURRENT_VERSION = APP_VERSION;

// Simplified update status
export const UpdateStatus = {
  IDLE: "idle",
  CHECKING: "checking",
  AVAILABLE: "available",
  NOT_AVAILABLE: "not_available",
  DOWNLOADING: "downloading",
  INSTALLING: "installing",
  ERROR: "error",
} as const;

export type UpdateStatusValue = (typeof UpdateStatus)[keyof typeof UpdateStatus];

/**
 * Typed failure thrown by checkForUpdates. Extends Error (instead of a bare
 * `{type, message}` object) so callers can treat it with the normal error
 * contract — instanceof, .stack, logging — while keeping the stable
 * machine-readable `type` the UI maps to localized copy.
 */
export class UpdateCheckError extends Error {
  type: string;
  originalError?: string;

  constructor(type: string, message: string, originalError?: string) {
    super(message);
    this.name = "UpdateCheckError";
    this.type = type;
    this.originalError = originalError;
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error ?? "");
}

function classifyCheckError(error: unknown): UpdateCheckError {
  const message = describeError(error);
  const lower = message.toLowerCase();

  let type = "Unknown";
  if (lower.includes("404") || lower.includes("not found") || lower.includes("could not fetch a valid release json")) {
    type = "Resource Not Found";
  } else if (
    lower.includes("network") ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("request") ||
    lower.includes("connect") ||
    lower.includes("dns") ||
    lower.includes("resolve")
  ) {
    type = "Network Connection";
  }

  return new UpdateCheckError(type, message, message);
}

class UpdateService {
  status: UpdateStatusValue;
  updateInfo: UpdateInfo | null;
  error: UpdateCheckError | null;
  private pendingUpdate: Update | null;

  constructor() {
    this.status = UpdateStatus.IDLE;
    this.updateInfo = null;
    this.error = null;
    this.pendingUpdate = null;
  }

  /** Release the Rust-side update resource for a check result we no longer use. */
  private async discardPendingUpdate(): Promise<void> {
    const pending = this.pendingUpdate;
    this.pendingUpdate = null;
    if (!pending) return;
    try {
      await pending.close();
    } catch {
      // The resource may already be released by the backend.
    }
  }

  /**
   * Check for updates through the Tauri updater plugin.
   * @returns Update information
   */
  async checkForUpdates(): Promise<UpdateInfo | { shouldUpdate: false; message: string }> {
    try {
      this.status = UpdateStatus.CHECKING;
      this.error = null;

      console.info("使用 Tauri updater 检查更新...");

      const update = await checkUpdater();

      // A previous check may have left a pending update resource behind.
      await this.discardPendingUpdate();

      if (!update) {
        this.updateInfo = null;
        this.status = UpdateStatus.NOT_AVAILABLE;
        console.info(`当前版本 ${CURRENT_VERSION} 已是最新版本`);
        return { shouldUpdate: false, message: "Already up to date" };
      }

      this.pendingUpdate = update;

      const sourceConfig = getCurrentUpdateSource();
      this.updateInfo = {
        version: update.version,
        date: update.date ?? "",
        body: update.body ?? "",
        prerelease: update.version.includes("-"),
        shouldUpdate: true,
        source: sourceConfig.name,
      };
      this.status = UpdateStatus.AVAILABLE;
      console.info(`发现新版本: ${update.version}`);
      return this.updateInfo;
    } catch (error: unknown) {
      console.error("检查更新失败:", error);
      this.status = UpdateStatus.ERROR;
      const checkError = classifyCheckError(error);
      this.error = checkError;
      throw checkError;
    }
  }

  /**
   * Download the pending update, verify its signature, and hand it to the
   * installer. On Windows the updater plugin exits the app and the installer
   * restarts it as the new version, so this call usually never resolves in
   * the old process.
   */
  async downloadAndInstall(onProgress?: (progress: UpdateDownloadProgress) => void): Promise<void> {
    if (!this.pendingUpdate) {
      throw new Error("没有可用的更新");
    }

    this.status = UpdateStatus.DOWNLOADING;
    this.error = null;

    let downloadedBytes = 0;
    let contentLength: number | null = null;

    try {
      await this.pendingUpdate.downloadAndInstall((event: DownloadEvent) => {
        switch (event.event) {
          case "Started":
            downloadedBytes = 0;
            contentLength = event.data.contentLength ?? null;
            onProgress?.({ stage: "downloading", downloadedBytes, contentLength });
            break;
          case "Progress":
            downloadedBytes += event.data.chunkLength;
            onProgress?.({ stage: "downloading", downloadedBytes, contentLength });
            break;
          case "Finished":
            onProgress?.({ stage: "installing", downloadedBytes, contentLength });
            break;
        }
      });
      this.status = UpdateStatus.INSTALLING;
    } catch (error: unknown) {
      // Keep the pending update so the user can retry the download.
      this.status = UpdateStatus.AVAILABLE;
      const message = describeError(error);
      this.error = new UpdateCheckError("Download Failed", message, message);
      throw error;
    }
  }

  /**
   * Get current status
   * @returns Status
   */
  getStatus(): UpdateStatusValue {
    return this.status;
  }

  /**
   * Get update information
   * @returns Update information
   */
  getUpdateInfo(): UpdateInfo | null {
    return this.updateInfo;
  }

  /**
   * Reset state
   */
  reset(): void {
    void this.discardPendingUpdate();
    this.status = UpdateStatus.IDLE;
    this.updateInfo = null;
    this.error = null;
  }

  /**
   * Simplified rate limiting - check once every 24 hours
   * @returns Whether update check is allowed
   */
  canCheckUpdate(): boolean {
    const lastCheck = storage.getItem<string>("lastUpdateCheck");
    if (!lastCheck) return true;

    const now = Date.now();
    const lastCheckTime = Number(lastCheck);
    if (!Number.isFinite(lastCheckTime) || lastCheckTime <= 0) return true;
    const hoursSinceLastCheck = (now - lastCheckTime) / (1000 * 60 * 60);

    return hoursSinceLastCheck >= 24;
  }

  /**
   * Record last check time
   */
  recordLastCheck(): void {
    storage.setItem("lastUpdateCheck", Date.now().toString());
  }

  /**
   * Get current version number
   * @returns Current version number
   */
  getCurrentVersion(): string {
    return CURRENT_VERSION;
  }

  /**
   * Get current update source information
   * @returns Current update source configuration
   */
  getCurrentUpdateSource() {
    return getCurrentUpdateSource();
  }
}

// Create singleton instance
export const updateService = new UpdateService();

// Check for updates on startup (simplified)
export const checkUpdateOnStartup = async (): Promise<void> => {
  if (updateService.canCheckUpdate()) {
    try {
      await updateService.checkForUpdates();
      updateService.recordLastCheck();
    } catch (error) {
      console.error("启动时检查更新失败:", error);
    }
  }
};
