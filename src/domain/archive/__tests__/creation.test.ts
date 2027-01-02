import { describe, expect, it } from "vitest";
import {
  addPlayerDraft,
  ALL_GALLERY_LEVELS,
  buildBatchCreateOptions,
  buildBatchTargets,
  buildSingleCreateOptions,
  clearPlayerInventory,
  createEmptyBatchDraft,
  createEmptySingleDraft,
  deselectVisibleLevels,
  filterGalleryLevels,
  isSingleDraftReady,
  mainRouteIndex,
  selectVisibleLevels,
  suggestArchiveName,
  toggleLevelSelection,
  updatePlayerInventory,
  updatePlayerSanity,
  validateArchiveNameInput,
  validateSteamId,
  type PlayerDraft,
} from "../creation";

describe("creation domain — steam id & player drafts", () => {
  it("accepts 17-digit online Steam IDs and trims whitespace", () => {
    expect(validateSteamId(" 76561198012345678 ")).toEqual({
      valid: true,
      steamId: "76561198012345678",
      isOfflinePlayer: false,
    });
  });

  it("converts offline format to its 5-digit prefix", () => {
    expect(validateSteamId("12345-123456789012345")).toEqual({
      valid: true,
      steamId: "12345",
      isOfflinePlayer: true,
    });
  });

  it("rejects malformed ids with distinct reasons", () => {
    expect(validateSteamId("  ").error).toBe("required");
    expect(validateSteamId("12345").error).toBe("format");
    expect(validateSteamId("12345-123").error).toBe("format");
    expect(validateSteamId("abcdefghijklmnopq").error).toBe("format");
  });

  it("adds, dedupes, updates loadout/sanity and removes players immutably", () => {
    const first = addPlayerDraft([], "76561198012345678", "p1");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.added.inventory).toHaveLength(12);
    expect(first.added.sanity).toBe(100);

    expect(addPlayerDraft(first.players, "76561198012345678", "p2")).toEqual({
      ok: false,
      error: "duplicate",
    });

    const offline = addPlayerDraft(first.players, "12345-123456789012345", "p2", "(本地)");
    expect(offline.ok && offline.players[1].username).toBe("12345(本地)");

    const withItem = updatePlayerInventory(first.players, "p1", 0, "AlmondWater");
    expect(withItem[0].inventory[0]).toBe("AlmondWater");
    expect(first.players[0].inventory[0]).toBeNull();
    expect(updatePlayerInventory(first.players, "p1", 99, "X")).toBeDefined();

    const withSanity = updatePlayerSanity(first.players, "p1", 140);
    expect(withSanity[0].sanity).toBe(100);
    expect(updatePlayerSanity(first.players, "p1", -4)[0].sanity).toBe(0);
    expect(clearPlayerInventory(withItem, "p1")[0].inventory.every((x) => x === null)).toBe(true);
  });
});

describe("creation domain — archive names", () => {
  it("enforces non-empty, no underscore, safe characters and max length", () => {
    expect(validateArchiveNameInput("   ").error).toBe("empty");
    expect(validateArchiveNameInput("a_b").error).toBe("underscore");
    expect(validateArchiveNameInput("bad/name").error).toBe("chars");
    expect(validateArchiveNameInput("x".repeat(65)).error).toBe("tooLong");
    expect(validateArchiveNameInput("Level 5 恐怖旅馆(1)").valid).toBe(true);
  });

  it("sanitises level labels with dots or underscores into readable defaults", () => {
    expect(suggestArchiveName("Level 0.11 腐烂的前厅")).toBe("Level 0 11 腐烂的前厅");
    expect(suggestArchiveName("LP_LevelPlasticMariana")).toBe("LP LevelPlasticMariana");
    expect(suggestArchiveName("___")).toBe("Archive");
  });
});

describe("creation domain — payloads", () => {
  it("maps single draft options including side-story and MEG flags", () => {
    const mainDraft = {
      ...createEmptySingleDraft(),
      levelKey: "Hotel",
      name: "  我的存档 ",
      players: [
        {
          id: "p1",
          steamId: "76561198012345678",
          isOfflinePlayer: false,
          username: null,
          sanity: 80,
          inventory: [null, "Flashlight", null],
        },
      ] satisfies PlayerDraft[],
    };
    expect(isSingleDraftReady(mainDraft)).toBe(true);
    const mainOpts = buildSingleCreateOptions(mainDraft, { tpl: 1 });
    expect(mainOpts).toMatchObject({
      archiveName: "我的存档",
      level: "Hotel",
      gameMode: "multiplayer",
      difficulty: "Normal",
      mainEnding: false,
      megUnlocked: true,
      players: [
        {
          steamId: "76561198012345678",
          inventory: [
            "None",
            "Flashlight",
            "None",
            "None",
            "None",
            "None",
            "None",
            "None",
            "None",
            "None",
            "None",
            "None",
          ],
          sanity: 80,
        },
      ],
    });

    const hubOpts = buildSingleCreateOptions({ ...mainDraft, levelKey: "TheHub" }, {});
    expect(hubOpts.megUnlocked).toBe(false);
    expect(hubOpts.mainEnding).toBe(false);

    const branchOpts = buildSingleCreateOptions({ ...mainDraft, levelKey: "Bunker" }, {});
    expect(branchOpts.mainEnding).toBe(true);
    expect(branchOpts.megUnlocked).toBe(true);
  });

  it("builds ordered batch targets with copies or a global numbered prefix", () => {
    expect(buildBatchTargets(["Hotel", "TheEnd"], 2, "")).toEqual([
      { name: "Hotel(1)", level: "Hotel" },
      { name: "Hotel(2)", level: "Hotel" },
      { name: "TheEnd(1)", level: "TheEnd" },
      { name: "TheEnd(2)", level: "TheEnd" },
    ]);
    expect(buildBatchTargets(["Hotel", "TheEnd"], 2, "速通")).toEqual([
      { name: "速通 (1)", level: "Hotel" },
      { name: "速通 (2)", level: "Hotel" },
      { name: "速通 (3)", level: "TheEnd" },
      { name: "速通 (4)", level: "TheEnd" },
    ]);
    expect(buildBatchTargets(["Hotel"], 1, "唯一")).toEqual([{ name: "唯一", level: "Hotel" }]);
    expect(buildBatchTargets(["Hotel"], 5, "唯一")).toHaveLength(5);
    expect(new Set(buildBatchTargets(["Hotel"], 5, "唯一").map((t) => t.name)).size).toBe(5);
    expect(buildBatchTargets(["L_AfterParty"], 1, "")).toEqual([{ name: "L AfterParty", level: "L_AfterParty" }]);
    const side = buildBatchCreateOptions({ name: "Level0", level: "Level0" }, "easy", {});
    expect(side).toMatchObject({ difficulty: "Easy", mainEnding: false, megUnlocked: false });
  });
});

describe("creation domain — gallery selection & filtering", () => {
  it("keeps selection order and never wipes hidden picks on select/clear visible", () => {
    let sel = toggleLevelSelection([], "B");
    sel = toggleLevelSelection(sel, "A");
    expect(sel).toEqual(["B", "A"]);
    sel = toggleLevelSelection(sel, "B");
    expect(sel).toEqual(["A"]);

    sel = selectVisibleLevels(sel, ["C", "A", "D"]);
    expect(sel).toEqual(["A", "C", "D"]);
    sel = deselectVisibleLevels(sel, ["C", "A"]);
    expect(sel).toEqual(["D"]);
  });

  it("filters across routes, localised labels and level numbers", () => {
    const labelOf = (key: string) => (key === "Level0" ? "Level 0 教学关卡" : key);
    const mainHits = filterGalleryLevels({ route: 0, query: "hotel", labelOf });
    expect(mainHits).toContain("Hotel");
    expect(mainHits.every((k) => k !== "Bunker")).toBe(true);

    const branchHits = filterGalleryLevels({ route: "all", query: "bunker", labelOf });
    expect(branchHits).toEqual(["Bunker"]);

    const numHits = filterGalleryLevels({ route: 0, query: "level 0", labelOf });
    expect(numHits[0]).toBe("Level0");
    expect(ALL_GALLERY_LEVELS.length).toBeGreaterThan(45);
    expect(mainRouteIndex("Level0")).toBe(1);
    expect(mainRouteIndex("Bunker")).toBeNull();
    expect(createEmptyBatchDraft().copies).toBe(1);
  });
});
