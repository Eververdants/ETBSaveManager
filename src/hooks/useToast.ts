/**
 * React toast hook — unified top-right notifications with action support.
 */
import { notify } from "@/services/notificationService";
import type { NotificationOptions } from "@/types";

export function useToast() {
  const showSuccess = (message: string, options: Omit<NotificationOptions, "message"> = {}): void => {
    void notify.success(message, { position: "top-right", ...options });
  };

  const showError = (message: string, options: Omit<NotificationOptions, "message"> = {}): void => {
    void notify.error(message, { position: "top-right", ...options });
  };

  const showFolder = (message: string): void => {
    void notify.info(message, { position: "top-right", icon: ["fas", "folder"] });
  };

  const showInfo = (message: string, options: Omit<NotificationOptions, "message"> = {}): void => {
    void notify.info(message, { position: "top-right", ...options });
  };

  const showWarning = (message: string, options: Omit<NotificationOptions, "message"> = {}): void => {
    void notify.warning(message, { position: "top-right", ...options });
  };

  return { showSuccess, showError, showFolder, showInfo, showWarning };
}
