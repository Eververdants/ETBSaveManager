/**
 * Nexus download queue.
 *
 * The Rust side owns the actual transfer and emits one progress event per
 * update; the download page reads this store and toasts carry the final result.
 */
import { create } from "zustand";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { t } from "@/i18n/loader";
import notify from "@/services/notificationService";
import {
  nexusDownloads,
  resolveNexusError,
  type NexusDownloadRequest,
  type NexusDownloadUpdate,
} from "@/services/nexusService";

export interface DownloadItem extends NexusDownloadUpdate {
  /** True until the backend sends its first progress event. */
  pending?: boolean;
}

interface DownloadStore {
  items: DownloadItem[];
  upsert: (update: NexusDownloadUpdate) => void;
  patch: (id: string, patch: Partial<DownloadItem>) => void;
}

export const useDownloadStore = create<DownloadStore>((set) => ({
  items: [],

  upsert: (update) =>
    set((state) => {
      const index = state.items.findIndex((item) => item.id === update.id);
      if (index === -1) {
        return { items: [update, ...state.items].slice(0, 20) };
      }
      const items = [...state.items];
      items[index] = { ...items[index], ...update, pending: false };
      return { items };
    }),

  patch: (id, patch) =>
    set((state) => ({
      items: state.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    })),
}));

let listening: Promise<UnlistenFn> | null = null;
let activeUnlisten: UnlistenFn | null = null;
let pendingDispose = false;

/** Subscribe once; the download page reads this store and toasts carry the result. */
export function initDownloadEvents(): Promise<UnlistenFn> {
  if (!listening) {
    pendingDispose = false;
    listening = listen<NexusDownloadUpdate>("nexus-download-progress", (event) => {
      const update = event.payload;
      useDownloadStore.getState().upsert(update);
      if (update.state === "completed") {
        void notify.success(t("mods.nexus.download.completedToast", { file: update.file_name }));
      } else if (update.state === "failed") {
        void notify.error(resolveNexusError(new Error(update.error ?? "nexus-download-interrupted"), t));
      }
    }).then((unlisten) => {
      activeUnlisten = unlisten;
      if (pendingDispose) {
        activeUnlisten = null;
        listening = null;
        unlisten();
      }
      return unlisten;
    });
  }
  return listening;
}

export function disposeDownloadEvents(unlisten?: UnlistenFn): void {
  const hadPending = listening !== null && activeUnlisten === null;
  (unlisten ?? activeUnlisten)?.();
  activeUnlisten = null;
  listening = null;
  // If listen() had not resolved yet, its .then handler unregisters as soon
  // as it does instead of leaking an orphan listener across remounts.
  pendingDispose = hadPending;
}

export async function startNexusDownload(
  request: NexusDownloadRequest,
  display: { modName: string; fileName: string },
): Promise<string> {
  const id = await nexusDownloads.start(request);
  useDownloadStore.getState().upsert({
    id,
    mod_id: request.mod_id,
    mod_name: display.modName,
    file_id: request.file_id,
    file_name: display.fileName,
    received: 0,
    total: 0,
    state: "downloading",
    path: null,
    error: null,
  });
  useDownloadStore.getState().patch(id, { pending: true });
  void notify.info(t("mods.nexus.download.directStarted", { file: display.fileName }));
  return id;
}

export default useDownloadStore;
