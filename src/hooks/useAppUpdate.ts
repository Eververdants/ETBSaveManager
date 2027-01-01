import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import { updateService, UpdateStatus } from "@/services/updateService";

export type AppUpdatePhase = "idle" | "checking" | "latest" | "available" | "error";

interface UpdateSnapshot {
  phase: AppUpdatePhase;
  availableVersion: string | null;
  errorType: string | null;
  downloading: boolean;
}

function initialSnapshot(): UpdateSnapshot {
  const existing = updateService.getUpdateInfo();
  return {
    phase: existing ? "available" : updateService.getStatus() === UpdateStatus.NOT_AVAILABLE ? "latest" : "idle",
    availableVersion: existing?.version ?? null,
    errorType: null,
    downloading: false,
  };
}

let snapshot = initialSnapshot();
let inFlightCheck: Promise<boolean> | null = null;
let inFlightDownload: Promise<void> | null = null;
const listeners = new Set<() => void>();

function patch(next: Partial<UpdateSnapshot>) {
  snapshot = { ...snapshot, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return snapshot;
}

export function useAppUpdate(autoCheck = false) {
  const { t } = useI18n();
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const check = useCallback((manual = true): Promise<boolean> => {
    if (inFlightCheck) return inFlightCheck;

    inFlightCheck = (async () => {
      patch({ phase: "checking", errorType: null });
      try {
        const result = await updateService.checkForUpdates();
        updateService.recordLastCheck();
        if (result.shouldUpdate) {
          patch({ phase: "available", availableVersion: result.version, errorType: null });
        } else {
          patch({ phase: "latest", availableVersion: null, errorType: null });
        }
        return true;
      } catch (error) {
        if (manual) {
          patch({
            phase: "error",
            errorType: (error as { type?: string })?.type ?? "Unknown",
          });
        } else {
          const existing = updateService.getUpdateInfo();
          patch({
            phase: existing ? "available" : "idle",
            availableVersion: existing?.version ?? null,
            errorType: null,
          });
        }
        return false;
      } finally {
        inFlightCheck = null;
      }
    })();

    return inFlightCheck;
  }, []);

  useEffect(() => {
    if (autoCheck && updateService.canCheckUpdate()) {
      void check(false);
    }
  }, [autoCheck, check]);

  const download = useCallback((): Promise<void> => {
    if (inFlightDownload) return inFlightDownload;
    inFlightDownload = (async () => {
      patch({ downloading: true });
      try {
        await updateService.downloadAndInstall();
      } catch {
        notify.error(t("settings.openDownloadPageFailed"));
      } finally {
        patch({ downloading: false });
        inFlightDownload = null;
      }
    })();
    return inFlightDownload;
  }, [t]);

  let errorMessage: string | null = null;
  if (state.phase === "error") {
    const key =
      state.errorType === "Rate Limit"
        ? "settings.rateLimitError"
        : state.errorType === "Network Connection"
          ? "settings.networkError"
          : state.errorType === "Resource Not Found"
            ? "settings.resourceNotFound"
            : state.errorType === "Access Restricted"
              ? "settings.accessDenied"
              : "settings.updateFailed";
    errorMessage = t(key);
  }

  return {
    phase: state.phase,
    availableVersion: state.availableVersion,
    errorMessage,
    checking: state.phase === "checking",
    downloading: state.downloading,
    check,
    download,
  };
}
