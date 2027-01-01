/**
 * Undo/redo history store (zustand).
 * Global singleton stack shared across pages.
 */
import { create } from "zustand";
import type { UndoAction } from "@/types";

interface HistoryAction extends UndoAction {
  id: string;
  timestamp: number;
}

const MAX_HISTORY = 50;

interface UndoState {
  past: HistoryAction[];
  future: HistoryAction[];
  pushAction: (action: UndoAction) => string;
  undo: () => Promise<string | null>;
  undoById: (id: string) => Promise<string | null>;
  redo: () => Promise<string | null>;
  lastActionDescription: () => string | null;
  clear: () => void;
}

export const useUndoStore = create<UndoState>((set, get) => ({
  past: [],
  future: [],

  pushAction: (action) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const entry: HistoryAction = {
      id,
      description: action.description,
      undo: action.undo,
      redo: action.redo || undefined,
      timestamp: Date.now(),
    };
    set((s) => {
      const past = [...s.past, entry];
      if (past.length > MAX_HISTORY) past.shift();
      return { past, future: [] };
    });
    return id;
  },

  undo: async () => {
    const { past } = get();
    if (past.length === 0) return null;
    const action = past[past.length - 1];
    set({ past: past.slice(0, -1) });
    try {
      if (typeof action.undo === "function") await action.undo();
      if (typeof action.redo === "function") {
        set((s) => ({ future: [...s.future, action] }));
      }
      return action.description;
    } catch (error) {
      console.error("[undo] failed:", error);
      set((s) => ({ past: [...s.past, action] }));
      throw error;
    }
  },

  undoById: async (id) => {
    const { past } = get();
    const index = past.findIndex((a) => a.id === id);
    if (index === -1) return null;
    const action = past[index];
    set({ past: past.filter((a) => a.id !== id) });
    try {
      if (typeof action.undo === "function") await action.undo();
      set((s) => ({
        future: typeof action.redo === "function" ? [...s.future, action] : s.future,
      }));
      return action.description;
    } catch (error) {
      console.error("[undo] failed:", error);
      set((s) => {
        const next = [...s.past];
        next.splice(Math.min(index, next.length), 0, action);
        return { past: next };
      });
      throw error;
    }
  },

  redo: async () => {
    const { future } = get();
    if (future.length === 0) return null;
    const action = future[future.length - 1];
    set({ future: future.slice(0, -1) });
    try {
      if (typeof action.redo === "function") await action.redo();
      set((s) => ({ past: [...s.past, action] }));
      return action.description;
    } catch (error) {
      console.error("[redo] failed:", error);
      set((s) => ({ future: [...s.future, action] }));
      throw error;
    }
  },

  lastActionDescription: () => {
    const { past } = get();
    return past.length ? past[past.length - 1].description : null;
  },

  clear: () => set({ past: [], future: [] }),
}));

export function useUndoRedo() {
  const past = useUndoStore((s) => s.past);
  const future = useUndoStore((s) => s.future);
  return {
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    pushAction: useUndoStore.getState().pushAction,
    undo: useUndoStore.getState().undo,
    undoById: useUndoStore.getState().undoById,
    redo: useUndoStore.getState().redo,
    lastActionDescription: useUndoStore.getState().lastActionDescription,
    clear: useUndoStore.getState().clear,
  };
}
