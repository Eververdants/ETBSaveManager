import { beforeEach, describe, expect, it, vi } from "vitest";

const storageMock = vi.hoisted(() => ({
  getItem: vi.fn((_: string, fallback: unknown) => fallback),
  setItem: vi.fn(),
}));

vi.mock("@/services/storageService", () => ({ default: storageMock }));
vi.mock("@/services/nexusService", () => ({
  default: {
    keyStatus: vi.fn(),
    catalog: vi.fn(),
    saveKey: vi.fn(),
    clearKey: vi.fn(),
  },
}));

import { NEXUS_FAVORITES_KEY, useNexusStore } from "@/stores/nexusStore";

describe("nexusStore local preferences", () => {
  beforeEach(() => {
    storageMock.setItem.mockClear();
    useNexusStore.setState({
      query: "",
      tag: null,
      sort: "downloads",
      favoritesOnly: false,
      favorites: [],
      previewModId: null,
    });
  });

  it("persists bookmarks and removes them without duplicating", () => {
    const { toggleFavorite } = useNexusStore.getState();
    toggleFavorite(12);
    toggleFavorite(34);
    expect(useNexusStore.getState().favorites).toEqual([12, 34]);
    expect(storageMock.setItem).toHaveBeenLastCalledWith(NEXUS_FAVORITES_KEY, [12, 34]);

    toggleFavorite(12);
    expect(useNexusStore.getState().favorites).toEqual([34]);
    expect(storageMock.setItem).toHaveBeenLastCalledWith(NEXUS_FAVORITES_KEY, [34]);
  });

  it("clearFilters resets only transient filters, preserving sort and bookmarks", () => {
    useNexusStore.setState({
      query: "lobby",
      tag: "Gameplay",
      favoritesOnly: true,
      favorites: [7],
      sort: "updated",
      previewModId: 7,
    });
    useNexusStore.getState().clearFilters();
    const state = useNexusStore.getState();
    expect(state.query).toBe("");
    expect(state.tag).toBeNull();
    expect(state.favoritesOnly).toBe(false);
    expect(state.favorites).toEqual([7]);
    expect(state.sort).toBe("updated");
    expect(state.previewModId).toBe(7);
  });
});
