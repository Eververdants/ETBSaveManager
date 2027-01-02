import { describe, it, expect, vi } from "vitest";

// Mock the React i18n store helpers so the test doesn't need locale packs.
const messages: Record<string, string> = {
  "LevelName_Display.Level0": "Level 0",
  "LevelName_Display.TheHub": "The Hub",
  "LevelName_Display.Poolrooms": "Level 37 - The Poolrooms",
  "LevelName_Display.LevelFun": "Level Fun",
  "LevelName_Display.TheEnd": "The End",
};

vi.mock("@/i18n/loader", () => ({
  te: (key: string): boolean => key in messages,
  t: (key: string, fallback?: string): string => messages[key] ?? fallback ?? key,
}));

import { getLevelName, useLevelUtils } from "@/utils/archive/level";

describe("getLevelName (standalone)", () => {
  it("returns translated level names when available and falls back to the key", () => {
    expect(getLevelName("Level0")).toBe("Level 0");
    expect(getLevelName("TheHub")).toBe("The Hub");
    expect(getLevelName("Poolrooms")).toBe("Level 37 - The Poolrooms");
    expect(getLevelName("TheEnd")).toBe("The End");
    expect(getLevelName("NonExistent")).toBe("NonExistent");
    expect(getLevelName("")).toBe("");
  });
});

describe("useLevelUtils", () => {
  it("returns correctly structured result", () => {
    const utils = useLevelUtils();
    expect(utils).toHaveProperty("getLevelName");
    expect(typeof utils.getLevelName).toBe("function");
  });

  it("returns translated level name when translation key exists", () => {
    const { getLevelName: translate } = useLevelUtils();
    expect(translate("Level0")).toBe("Level 0");
    expect(translate("TheHub")).toBe("The Hub");
    expect(translate("Poolrooms")).toBe("Level 37 - The Poolrooms");
    expect(translate("LevelFun")).toBe("Level Fun");
    expect(translate("TheEnd")).toBe("The End");
  });

  it("falls back to raw key when translation does not exist", () => {
    const { getLevelName: translate } = useLevelUtils();
    expect(translate("NonExistentKey")).toBe("NonExistentKey");
    expect(translate("")).toBe("");
  });

  it("falls back for level keys not in the message table", () => {
    const { getLevelName: translate } = useLevelUtils();
    expect(translate("Bunker")).toBe("Bunker");
    expect(translate("Level922")).toBe("Level922");
    expect(translate("Level94")).toBe("Level94");
  });

  it("returns translated results consistently across multiple calls", () => {
    const { getLevelName: translate } = useLevelUtils();
    expect(translate("Level0")).toBe("Level 0");
    expect(translate("Level0")).toBe("Level 0");
    expect(translate("TheHub")).toBe("The Hub");
    expect(translate("Level0")).toBe("Level 0");
  });
});
