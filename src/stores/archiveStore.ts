/**
 * Global archive store (zustand).
 * Owns the archive list, loading states and MAINSAVE health probe.
 */
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import type { ArchiveData } from "@/types";
import { t } from "@/i18n/loader";
import notify from "@/services/notificationService";
import scheduler from "@/services/resourceScheduler";

export interface MainsaveStatus {
  missing: boolean;
  readable: boolean;
  error: string | null;
}

const difficultyMap: Record<string, string> = {
  简单难度: "easy",
  普通难度: "normal",
  困难难度: "hard",
  噩梦难度: "nightmare",
};

export function normalizeDifficulty(value?: string | null): string {
  if (!value) return "normal";
  return difficultyMap[value] || value.toLowerCase();
}

function mapArchive(item: {
  id: number;
  name: string;
  displayName?: string | null;
  difficulty: string;
  actualDifficulty?: string;
  mode?: string;
  date?: string;
  currentLevel?: string;
  isVisible?: boolean;
  path?: string;
}): ArchiveData {
  const diff = normalizeDifficulty(item.difficulty);
  return {
    id: item.id,
    name: item.name,
    displayName: item.displayName ?? null,
    currentLevel: item.currentLevel || "Level0",
    gameMode: "multiplayer",
    archiveDifficulty: diff,
    actualDifficulty: normalizeDifficulty(item.actualDifficulty || item.difficulty),
    isVisible: item.isVisible === true,
    path: item.path ?? "",
    date: item.date ?? new Date().toISOString(),
  };
}

function insertSortedByName(arr: ArchiveData[], item: ArchiveData): ArchiveData[] {
  const next = [...arr];
  const insertAt = next.findIndex((a) => a.name.localeCompare(item.name) > 0);
  if (insertAt === -1) next.push(item);
  else next.splice(insertAt, 0, item);
  return next;
}

interface ArchiveState {
  archives: ArchiveData[];
  loading: boolean;
  dataLoadComplete: boolean;
  mainsaveStatus: MainsaveStatus | null;
  /** Shared facet filters used by both the titlebar search capsule and Home's card grid. */
  archiveDifficulty: string;
  visibility: string;
  setArchiveDifficulty: (value: string) => void;
  setVisibility: (value: string) => void;
  load: (opts?: { silent?: boolean }) => Promise<boolean>;
  refresh: (opts?: { silent?: boolean }) => Promise<void>;
  removeLocal: (archive: ArchiveData) => ArchiveData | null;
  restoreLocal: (archive: ArchiveData) => void;
  updateVisibility: (archiveId: number, isVisible: boolean, path?: string) => void;
}

function findIndexByArchive(archives: ArchiveData[], archive: Pick<ArchiveData, "id" | "path">): number {
  if (archive.path) {
    const p = archive.path.toLowerCase();
    const idx = archives.findIndex((a) => a.path && a.path.toLowerCase() === p);
    if (idx !== -1) return idx;
  }
  return archives.findIndex((a) => a.id === archive.id);
}

let loadGeneration = 0;
let activeNonSilentLoads = 0;

function loadStoredFacets(): { archiveDifficulty: string; visibility: string } {
  try {
    const raw = sessionStorage.getItem("archive-list-filters");
    if (raw) {
      const parsed = JSON.parse(raw) as { selectedArchiveDifficulty?: unknown; selectedVisibility?: unknown };
      return {
        archiveDifficulty: typeof parsed.selectedArchiveDifficulty === "string" ? parsed.selectedArchiveDifficulty : "",
        visibility: typeof parsed.selectedVisibility === "string" ? parsed.selectedVisibility : "",
      };
    }
  } catch {
    /* ignore storage errors */
  }
  return { archiveDifficulty: "", visibility: "" };
}

export const useArchiveStore = create<ArchiveState>((set, get) => ({
  archives: [],
  loading: false,
  dataLoadComplete: false,
  mainsaveStatus: null,
  ...loadStoredFacets(),
  setArchiveDifficulty: (value) => set({ archiveDifficulty: value }),
  setVisibility: (value) => set({ visibility: value }),

  load: async (opts = {}) => {
    const { silent = false } = opts;
    const gen = ++loadGeneration;
    if (!silent) {
      activeNonSilentLoads += 1;
      set({ loading: true, archives: [], dataLoadComplete: false });
      scheduler.beginOperation("loading-archives", { totalItems: 0, completedItems: 0 });
    }
    try {
      const [result, status] = await Promise.all([
        tauriArchiveAdapter.loadAllArchives(),
        invoke<MainsaveStatus>("get_mainsave_status").catch(() => null),
      ]);
      if (gen !== loadGeneration) return false;
      if (!result.success) {
        throw new Error(result.error || t("archiveCard.loadFailed"));
      }
      const archives = (result.data ?? [])
        .map((a) =>
          mapArchive({
            ...a,
            difficulty: a.difficulty,
            actualDifficulty: a.actualDifficulty,
            mode: a.mode,
            currentLevel: a.currentLevel,
            isVisible: a.isVisible,
          }),
        )
        .sort((a, b) => a.name.localeCompare(b.name));
      set({ archives, dataLoadComplete: true, mainsaveStatus: status ?? null });
      return true;
    } catch (error) {
      console.error("Failed to load archives:", error);
      if (gen !== loadGeneration) return false;
      set({ dataLoadComplete: true, mainsaveStatus: null });
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes("Save directory not found")) {
        notify.error(t("archiveCard.saveDirNotFound", "Please open the game first"));
      } else {
        notify.error(`${t("archiveCard.loadFailed", "Failed to load archives")}: ${msg}`);
      }
      return false;
    } finally {
      if (!silent) {
        activeNonSilentLoads = Math.max(0, activeNonSilentLoads - 1);
        if (activeNonSilentLoads === 0) scheduler.endOperation("loading-archives");
      }
      // The latest load always settles `loading`, even when it is a silent
      // refresh that superseded a non-silent one (which set loading=true).
      if (gen === loadGeneration) {
        setTimeout(() => {
          if (gen === loadGeneration) set({ loading: false });
        }, 200);
      }
    }
  },

  refresh: async (opts = {}) => {
    await get().load({ silent: opts.silent ?? true });
  },

  removeLocal: (archive) => {
    const current = get().archives;
    const idx = findIndexByArchive(current, archive);
    if (idx === -1) return null;
    const removed = current[idx];
    set({ archives: current.filter((_, i) => i !== idx) });
    return { ...removed };
  },

  restoreLocal: (archive) => {
    set((state) => ({ archives: insertSortedByName(state.archives, archive) }));
  },

  updateVisibility: (archiveId, isVisible, path) => {
    set((state) => {
      let idx = -1;
      if (path) {
        const p = path.toLowerCase();
        idx = state.archives.findIndex((a) => a.path && a.path.toLowerCase() === p);
      }
      if (idx === -1) idx = state.archives.findIndex((a) => a.id === archiveId);
      if (idx === -1) return state;
      const next = state.archives.slice();
      next[idx] = { ...next[idx], isVisible };
      return { archives: next };
    });
  },
}));

export function selectArchiveStats(state: ArchiveState): { total: number; visible: number; hidden: number } {
  let visible = 0;
  for (const a of state.archives) if (a.isVisible) visible++;
  return { total: state.archives.length, visible, hidden: state.archives.length - visible };
}

export type { ArchiveData };
