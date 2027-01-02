import { describe, expect, it } from "vitest";
import {
  buildPlayerSaveMaps,
  clampSanity,
  createDraftSnapshot,
  nextActivePlayerIndex,
  normalizeDifficulty,
  normalizeInventory,
  resolveInitialEndingId,
  validateSteamIdInput,
  type EditablePlayer,
} from "@/utils/archive/editState";

function player(overrides: Partial<EditablePlayer> = {}): EditablePlayer {
  return {
    steamId: "76561198000000001",
    originalSteamId: "76561198000000001_+_|0123456789abcdef0123456789abcdef",
    inventory: Array(12).fill(null),
    sanity: 100,
    username: null,
    isOfflinePlayer: false,
    ...overrides,
  };
}

describe("editArchiveState", () => {
  it("normalizes backend difficulty casing and unknown values", () => {
    expect(normalizeDifficulty("Nightmare")).toBe("nightmare");
    expect(normalizeDifficulty(" HARD ")).toBe("hard");
    expect(normalizeDifficulty("unknown")).toBe("normal");
    expect(normalizeDifficulty(null)).toBe("normal");
  });

  it("validates 17-digit Steam IDs and 5-15 offline IDs", () => {
    expect(validateSteamIdInput(" 76561198000000001 ")).toEqual({
      valid: true,
      processedSteamId: "76561198000000001",
      isOfflinePlayer: false,
    });
    expect(validateSteamIdInput("12345-123456789012345")).toEqual({
      valid: true,
      processedSteamId: "12345",
      isOfflinePlayer: true,
    });
    expect(validateSteamIdInput("")).toEqual({ valid: false, reason: "required" });
    expect(validateSteamIdInput("12345-abcdefghijklmno")).toEqual({ valid: false, reason: "format" });
    expect(validateSteamIdInput("1234567890")).toEqual({ valid: false, reason: "length" });
    expect(validateSteamIdInput("steamid123")).toEqual({ valid: false, reason: "format" });
  });

  it("clamps sanity and normalizes inventory slots to 12 items", () => {
    expect(clampSanity(140)).toBe(100);
    expect(clampSanity(-3)).toBe(0);
    expect(clampSanity(Number.NaN)).toBe(100);
    const normalized = normalizeInventory(["AlmondWater", "None", "", null]);
    expect(normalized).toHaveLength(12);
    expect(normalized.slice(0, 4)).toEqual(["AlmondWater", null, null, null]);
  });

  it("tracks dirty state by canonical draft content", () => {
    const base = { name: "Alpha", currentLevel: "Level0", difficulty: "Normal", players: [player()] };
    const initial = createDraftSnapshot(base);
    expect(createDraftSnapshot({ ...base, difficulty: "normal" })).toBe(initial);
    expect(createDraftSnapshot({ ...base, currentLevel: "LevelFun" })).not.toBe(initial);
    expect(createDraftSnapshot({ ...base, players: [player({ sanity: 50 })] })).not.toBe(initial);
  });

  it("keeps active player selection stable after removals", () => {
    expect(nextActivePlayerIndex(2, 0, 3)).toBe(1);
    expect(nextActivePlayerIndex(1, 1, 2)).toBe(1);
    expect(nextActivePlayerIndex(2, 2, 2)).toBe(1);
    expect(nextActivePlayerIndex(0, 0, 0)).toBe(0);
  });

  it("writes back original UE keys when unchanged and new keys for new players", () => {
    const existing = player();
    const added = player({
      steamId: "76561198000000099",
      originalSteamId: undefined,
      inventory: ["Flashlight", "None"],
      sanity: 65,
    });
    const maps = buildPlayerSaveMaps([existing, added]);
    expect(Object.keys(maps.playerSanity)).toEqual([existing.originalSteamId, "76561198000000099"]);
    expect(maps.playerSanity["76561198000000099"]).toBe(65);
    expect(maps.playerInventory["76561198000000099"]).toHaveLength(12);
    expect(maps.playerInventory["76561198000000099"][0].item.name).toBe("Flashlight");
    expect(maps.playerInventory["76561198000000099"][1].item.name).toBe("None");
  });

  it("opens a route tab containing the selected level", () => {
    expect(resolveInitialEndingId("Bunker")).toBe(1);
    expect(resolveInitialEndingId("Level974")).toBe(3);
    expect(resolveInitialEndingId("Level0")).toBe(0);
    expect(resolveInitialEndingId("MissingLevel")).toBe(0);
  });
});
