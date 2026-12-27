import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrashedArchive } from "@/domain/archive/models";
import { useTrashStore } from "@/stores/trashStore";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";

vi.mock("@/adapters/tauri/archiveAdapter", () => ({
  tauriArchiveAdapter: { loadTrashedArchives: vi.fn() },
}));

const loadMock = vi.mocked(tauriArchiveAdapter.loadTrashedArchives);

function item(id: number): TrashedArchive {
  return {
    id,
    name: `Trash ${id}`,
    difficulty: "Easy",
    mode: "Multiplayer",
    date: "2026-12-26",
    path: `C:/Trash/${id}.sav.trash`,
    originalPath: `C:/Saves/${id}.sav`,
    fileSize: 2048,
  };
}

beforeEach(() => {
  loadMock.mockReset();
  useTrashStore.setState({
    items: [],
    loading: false,
    refreshing: false,
    loadedOnce: false,
    loadError: false,
    query: "",
    difficulty: "",
    spotlightPath: null,
  });
});

describe("useTrashStore", () => {
  it("owns trash items and titlebar search state without touching other stores", async () => {
    loadMock.mockResolvedValueOnce({ success: true, data: [item(1), item(2)] });
    expect(await useTrashStore.getState().load()).toBe(true);
    expect(useTrashStore.getState().items.map((x) => x.id)).toEqual([1, 2]);

    useTrashStore.getState().setQuery("Trash");
    useTrashStore.getState().setDifficulty("easy");
    useTrashStore.getState().spotlight("C:/Saves/1.sav");
    useTrashStore.getState().resetSearch();

    const state = useTrashStore.getState();
    expect(state.items).toHaveLength(2);
    expect(state.query).toBe("");
    expect(state.difficulty).toBe("");
    expect(state.spotlightPath).toBeNull();
  });

  it("keeps cached items on silent refresh failure and flags initial load errors", async () => {
    useTrashStore.getState().setItems(() => [item(1)]);
    loadMock.mockResolvedValueOnce({ success: false, error: "io" });
    expect(await useTrashStore.getState().load({ silent: true })).toBe(false);
    expect(useTrashStore.getState().items).toHaveLength(1);
    expect(useTrashStore.getState().loadError).toBe(false);

    useTrashStore.getState().setItems(() => []);
    loadMock.mockRejectedValueOnce(new Error("io"));
    expect(await useTrashStore.getState().load()).toBe(false);
    expect(useTrashStore.getState().loadError).toBe(true);
  });
});
