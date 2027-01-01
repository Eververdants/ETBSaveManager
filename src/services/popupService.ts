/**
 * Popup service backed by a zustand store (rendered by PopupHost).
 */
import { create } from "zustand";
import { CircleCheck, CircleX, Info, TriangleAlert } from "lucide-react";
import type { PopupOptions } from "@/types/ui";

interface PopupState {
  current: (PopupOptions & { id: number }) | null;
  show: (options: PopupOptions) => void;
  close: () => void;
}

let seq = 0;

export const usePopupStore = create<PopupState>((set, get) => ({
  current: null,
  show: (options) => {
    const prev = get().current;
    if (prev?.onClose) {
      try {
        prev.onClose();
      } catch (e) {
        console.warn("[PopupService] onClose threw:", e);
      }
    }
    set({ current: { ...options, id: ++seq } });
  },
  close: () => {
    const current = get().current;
    set({ current: null });
    if (current?.onClose) {
      try {
        current.onClose();
      } catch (e) {
        console.warn("[PopupService] onClose threw:", e);
      }
    }
  },
}));

export const showPopup = (options: PopupOptions): void => {
  usePopupStore.getState().show(options);
};

export const showSuccess = (message: string, options: Partial<PopupOptions> = {}): void => {
  showPopup({ message, type: "success", icon: CircleCheck, ...options });
};

export const showError = (message: string, options: Partial<PopupOptions> = {}): void => {
  showPopup({ message, type: "error", icon: CircleX, ...options });
};

export const showWarning = (message: string, options: Partial<PopupOptions> = {}): void => {
  showPopup({ message, type: "warning", icon: TriangleAlert, ...options });
};

export const showInfo = (message: string, options: Partial<PopupOptions> = {}): void => {
  showPopup({ message, type: "info", icon: Info, ...options });
};
