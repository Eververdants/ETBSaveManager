/**
 * React toast hook — unified top-right notifications with action support.
 *
 * The returned object is memoised so it can sit in `useCallback` dependency
 * lists without invalidating every consumer on each render: an unstable toast
 * object was re-creating every archive-card callback on every state change,
 * which defeated `memo(ArchiveCard)` and re-rendered the whole grid.
 */
import { useMemo } from "react";
import { Folder } from "lucide-react";
import { notify } from "@/services/notificationService";
import type { NotificationOptions } from "@/types";

export function useToast() {
  return useMemo(() => {
    const showSuccess = (message: string, options: Omit<NotificationOptions, "message"> = {}): void => {
      void notify.success(message, { position: "top-right", ...options });
    };

    const showError = (message: string, options: Omit<NotificationOptions, "message"> = {}): void => {
      void notify.error(message, { position: "top-right", ...options });
    };

    const showFolder = (message: string): void => {
      void notify.info(message, { position: "top-right", icon: Folder });
    };

    const showInfo = (message: string, options: Omit<NotificationOptions, "message"> = {}): void => {
      void notify.info(message, { position: "top-right", ...options });
    };

    const showWarning = (message: string, options: Omit<NotificationOptions, "message"> = {}): void => {
      void notify.warning(message, { position: "top-right", ...options });
    };

    return { showSuccess, showError, showFolder, showInfo, showWarning };
  }, []);
}
