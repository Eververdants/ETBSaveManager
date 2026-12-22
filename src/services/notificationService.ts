/**
 * Notification store + service (React, no Vue runtime mounting).
 */
import { create } from "zustand";
import type { NotificationOptions } from "@/types/ui";

export interface ToastItem extends NotificationOptions {
  id: string;
  createdAt: number;
}

interface NotificationState {
  items: ToastItem[];
  add: (options: NotificationOptions) => string;
  remove: (id: string) => void;
  clear: () => void;
}

let seq = 0;

export const useNotificationStore = create<NotificationState>((set) => ({
  items: [],
  add: (options) => {
    const id = `toast-${Date.now()}-${++seq}`;
    set((state) => ({ items: [...state.items, { ...options, id, createdAt: Date.now() }] }));
    return id;
  },
  remove: (id) => set((state) => ({ items: state.items.filter((t) => t.id !== id) })),
  clear: () => set({ items: [] }),
}));

const show = async (options: NotificationOptions): Promise<string> => useNotificationStore.getState().add(options);
const close = async (id: string): Promise<void> => useNotificationStore.getState().remove(id);
const closeAll = async (): Promise<void> => useNotificationStore.getState().clear();

export const notify = {
  show,
  success: (message: string, options: Partial<NotificationOptions> = {}) =>
    show({ message, type: "success", ...options }),
  error: (message: string, options: Partial<NotificationOptions> = {}) => show({ message, type: "error", ...options }),
  warning: (message: string, options: Partial<NotificationOptions> = {}) =>
    show({ message, type: "warning", ...options }),
  info: (message: string, options: Partial<NotificationOptions> = {}) => show({ message, type: "info", ...options }),
  close,
  closeAll,
};

export default notify;
export { show as showPopup, show as showSuccess, show as showError, show as showWarning, show as showInfo };
