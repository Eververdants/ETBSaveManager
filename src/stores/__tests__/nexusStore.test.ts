import { beforeEach, describe, expect, it, vi } from "vitest";

const storageMock = vi.hoisted(() => ({
  getItem: vi.fn((_: string, fallback: unknown) => fallback),
  setItem: vi.fn(),
}));

vi.mock("@/services/storageService", () => ({ default: storageMock }));
vi.mock("@/services/mods/nexusService", () => ({
  default: {
    keyStatus: vi.fn(),
    catalog: vi.fn(),
    saveKey: vi.fn(),
    clearKey: vi.fn(),
  },
}));

import { NEXUS_FAVORITES_KEY, useNexusStore } from "@/stores/nexusStore";
import nexusService, { type NexusCatalog, type NexusKeyStatus } from "@/services/mods/nexusService";

function makeCatalog(overrides: Partial<NexusCatalog> = {}): NexusCatalog {
  return {
    mods: [],
    total: 0,
    fetched_at: 0,
    cached: false,
    throttled: false,
    needs_key: false,
    stale: false,
    requests_today: 0,
    quota: null,
    game_url: "https://www.nexusmods.com/escapethebackrooms",
    ...overrides,
  };
}

const savedKeyStatus: NexusKeyStatus = {
  configured: true,
  valid: true,
  key_hint: "abcd",
  user_name: "tester",
  is_premium: false,
  message: null,
};

describe("nexusStore local preferences", () => {
  beforeEach(() => {
    storageMock.setItem.mockClear();
    useNexusStore.setState({
      query: "",
      tag: null,
      sort: "downloads",
      favoritesOnly: false,
      favorites: [],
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
    });
    useNexusStore.getState().clearFilters();
    const state = useNexusStore.getState();
    expect(state.query).toBe("");
    expect(state.tag).toBeNull();
    expect(state.favoritesOnly).toBe(false);
    expect(state.favorites).toEqual([7]);
    expect(state.sort).toBe("updated");
  });

  it("saveKey keeps the saved key when the follow-up catalog refresh fails", async () => {
    vi.mocked(nexusService.saveKey).mockResolvedValue(savedKeyStatus);
    vi.mocked(nexusService.catalog).mockRejectedValue(new Error("nexus-offline"));
    useNexusStore.setState({ keyStatus: null, catalog: null, failed: false });

    await expect(useNexusStore.getState().saveKey("my-secret-key")).resolves.toEqual(savedKeyStatus);
    const state = useNexusStore.getState();
    expect(state.keyStatus).toEqual(savedKeyStatus);
    expect(state.catalog).toBeNull();
    expect(state.failed).toBe(true);
  });

  it("saveKey clears a stale needs-key catalog when the refresh fails", async () => {
    vi.mocked(nexusService.saveKey).mockResolvedValue(savedKeyStatus);
    vi.mocked(nexusService.catalog).mockRejectedValue(new Error("nexus-offline"));
    useNexusStore.setState({ keyStatus: null, catalog: makeCatalog({ needs_key: true }), failed: false });

    await expect(useNexusStore.getState().saveKey("my-secret-key")).resolves.toEqual(savedKeyStatus);
    const state = useNexusStore.getState();
    expect(state.keyStatus).toEqual(savedKeyStatus);
    expect(state.catalog?.needs_key).toBe(false);
    expect(state.failed).toBe(false);
  });

  it("saveKey refreshes the catalog on success", async () => {
    const refreshed = makeCatalog({ total: 1, fetched_at: 123 });
    vi.mocked(nexusService.saveKey).mockResolvedValue(savedKeyStatus);
    vi.mocked(nexusService.catalog).mockResolvedValue(refreshed);
    useNexusStore.setState({ keyStatus: null, catalog: null, failed: true });

    await expect(useNexusStore.getState().saveKey("my-secret-key")).resolves.toEqual(savedKeyStatus);
    const state = useNexusStore.getState();
    expect(state.catalog).toEqual(refreshed);
    expect(state.failed).toBe(false);
    expect(nexusService.catalog).toHaveBeenCalledWith(true);
  });
});
