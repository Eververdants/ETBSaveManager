import { create } from "zustand";
import type { NotificationOptions } from "@/types/ui";
import { MAX_ACTIVE_TOASTS } from "@/utils/toastLayout";

export type ToastTone = "success" | "error" | "warning" | "info";

export interface ToastItem extends NotificationOptions {
  id: string;
  createdAt: number;
  closing: boolean;
  count: number;
}

interface NotificationState {
  items: ToastItem[];
  add: (options: NotificationOptions) => string;
  remove: (id: string) => void;
  finalizeRemove: (id: string) => void;
  clear: () => void;
}

let seq = 0;

export function normalizeToastTone(type?: string): ToastTone {
  return type === "success" || type === "error" || type === "warning" || type === "info" ? type : "info";
}

function emitClose(items: readonly ToastItem[]): void {
  for (const item of items) {
    try {
      item.onClose?.(item.id);
    } catch (error) {
      console.warn("[NotificationService] onClose threw:", error);
    }
  }
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  items: [],

  add: (options) => {
    const now = Date.now();
    const type = normalizeToastTone(options.type);
    const existing = [...get().items].reverse().find((item) => item.message === options.message && item.type === type);

    if (existing) {
      const merged: ToastItem = {
        ...existing,
        ...options,
        type,
        icon: options.icon ?? existing.icon,
        actions: options.actions ?? existing.actions,
        duration: options.duration ?? existing.duration,
        createdAt: now,
        closing: false,
        count: existing.closing ? 1 : existing.count + 1,
      };
      set((state) => ({
        items: [...state.items.filter((item) => item.id !== existing.id), merged],
      }));
      return existing.id;
    }

    const id = `toast-${now}-${++seq}`;
    const created: ToastItem = { ...options, id, type, createdAt: now, closing: false, count: 1 };
    const withCreated = [...get().items, created];
    const active = withCreated.filter((item) => !item.closing);
    const overflowIds = new Set(
      active.length > MAX_ACTIVE_TOASTS
        ? active.slice(0, active.length - MAX_ACTIVE_TOASTS).map((item) => item.id)
        : [],
    );
    set({
      items: withCreated.map((item) => (overflowIds.has(item.id) ? { ...item, closing: true } : item)),
    });
    return id;
  },

  remove: (id) => {
    if (!get().items.some((item) => item.id === id && !item.closing)) return;
    set((state) => ({
      items: state.items.map((item) => (item.id === id ? { ...item, closing: true } : item)),
    }));
  },

  finalizeRemove: (id) => {
    const target = get().items.find((item) => item.id === id);
    if (!target || !target.closing) return;
    set((state) => ({ items: state.items.filter((item) => item.id !== id) }));
    emitClose([target]);
  },

  clear: () => {
    if (!get().items.some((item) => !item.closing)) return;
    set((state) => ({
      items: state.items.map((item) => (item.closing ? item : { ...item, closing: true })),
    }));
  },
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
