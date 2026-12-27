/**
 * Nexus download queue.
 *
 * The Rust side owns the actual transfer and emits one progress event per
 * update; this store keeps the tray and the detail page in sync.
 */
import { create } from "zustand";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { nexusDownloads, type NexusDownloadRequest, type NexusDownloadUpdate } from "@/services/nexusService";

export interface DownloadItem extends NexusDownloadUpdate {
  /** True until the backend sends its first progress event. */
  pending?: boolean;
}

interface DownloadStore {
  items: DownloadItem[];
  collapsed: boolean;
  upsert: (update: NexusDownloadUpdate) => void;
  patch: (id: string, patch: Partial<DownloadItem>) => void;
  remove: (id: string) => void;
  clearFinished: () => void;
  setCollapsed: (collapsed: boolean) => void;
}

export const useDownloadStore = create<DownloadStore>((set) => ({
  items: [],
  collapsed: false,

  upsert: (update) =>
    set((state) => {
      const index = state.items.findIndex((item) => item.id === update.id);
      if (index === -1) {
        return { items: [update, ...state.items].slice(0, 20), collapsed: false };
      }
      const items = [...state.items];
      items[index] = { ...items[index], ...update, pending: false };
      return { items };
    }),

  patch: (id, patch) =>
    set((state) => ({
      items: state.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    })),

  remove: (id) => set((state) => ({ items: state.items.filter((item) => item.id !== id) })),

  clearFinished: () => set((state) => ({ items: state.items.filter((item) => item.state === "downloading") })),

  setCollapsed: (collapsed) => set({ collapsed }),
}));

let listening: Promise<UnlistenFn> | null = null;

/** Subscribe once; the tray and the detail page both read the same store. */
export function initDownloadEvents(): Promise<UnlistenFn> {
  if (!listening) {
    listening = listen<NexusDownloadUpdate>("nexus-download-progress", (event) => {
      useDownloadStore.getState().upsert(event.payload);
    });
  }
  return listening;
}

export function disposeDownloadEvents(unlisten?: UnlistenFn): void {
  unlisten?.();
  listening = null;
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
  return id;
}

export async function openNexusFilesPage(url: string, modId: number, modName: string, fileId?: number): Promise<void> {
  await nexusDownloads.openWindow(url, modId, modName, fileId);
}

export default useDownloadStore;
