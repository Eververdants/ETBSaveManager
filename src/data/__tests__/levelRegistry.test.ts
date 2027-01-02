import { describe, expect, it } from "vitest";
import { ENDING_LEVELS } from "@/data/endingsData";
import { MAIN_STORYLINE_LEVELS } from "@/utils/archiveCreationUtils";
import zhCNPack from "@/i18n/locales/zh-CN/archive.json";
import zhTWPack from "@/i18n/locales/zh-TW/archive.json";
import enUSPack from "@/i18n/locales/en-US/archive.json";

const zhCN = zhCNPack.LevelName_Display;
const zhTW = zhTWPack.LevelName_Display;
const enUS = enUSPack.LevelName_Display;

const levelImages = import.meta.glob("../../../public/images/ETB/*.webp", { eager: true });
const rustSources = import.meta.glob("../../../src-tauri/src/*.rs", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;

const rustSource = (name: string): string => {
  const entry = Object.entries(rustSources).find(([path]) => path.endsWith(`/${name}`));
  if (!entry) throw new Error(`missing Rust source: ${name}`);
  return entry[1];
};

/** Extract the LevelName (second tuple element) column from a Rust level table. */
function extractRustLevelNames(source: string, constName: string): string[] {
  const block = source.match(new RegExp(`const ${constName}[^=]*=\\s*&\\[([\\s\\S]*?)\\];`));
  if (!block) throw new Error(`table not found: ${constName}`);
  return [...block[1].matchAll(/\("[^"]*",\s*"([^"]+)"\)/g)].map((m) => m[1]);
}

const allLevels = [...new Set(Object.values(ENDING_LEVELS).flat())];

describe("level registry consistency", () => {
  it("gives every route level a translation in all bundled locales and a preview image", () => {
    const locales: Array<[string, Record<string, string>]> = [
      ["zh-CN", zhCN],
      ["zh-TW", zhTW],
      ["en-US", enUS],
    ];
    for (const level of allLevels) {
      for (const [locale, messages] of locales) {
        expect(messages[level], `${locale} missing LevelName_Display.${level}`).toBeTruthy();
      }
      const imageKey = Object.keys(levelImages).find((p) => p.endsWith(`/images/ETB/${level}.webp`));
      expect(imageKey, `missing preview image for ${level}`).toBeTruthy();
    }
  });

  it("places the Afterparty update levels on the main route in game progression order", () => {
    const mainRoute = ENDING_LEVELS[0];
    expect(mainRoute.indexOf("L_AfterParty")).toBe(mainRoute.indexOf("LevelFun") + 1);
    expect(mainRoute.indexOf("LD_WinterPark")).toBe(mainRoute.indexOf("Zone4") + 1);
    expect(mainRoute.indexOf("L_B25")).toBe(mainRoute.indexOf("LD_WinterPark") + 1);
    expect(mainRoute.indexOf("Level52")).toBe(mainRoute.indexOf("L_B25") + 1);
  });

  it("keeps MAIN_STORYLINE_LEVELS as the main-route prefix ending at The End", () => {
    expect(MAIN_STORYLINE_LEVELS).toContain("L_AfterParty");
    expect(MAIN_STORYLINE_LEVELS[MAIN_STORYLINE_LEVELS.length - 1]).toBe("TheEnd");
    expect(MAIN_STORYLINE_LEVELS).toEqual(ENDING_LEVELS[0].slice(0, MAIN_STORYLINE_LEVELS.length));
  });

  it("keeps the Rust level tables in sync with ENDING_LEVELS[0]", () => {
    const newSave = rustSource("new_save.rs");
    expect(extractRustLevelNames(newSave, "ALL_LEVELS")).toEqual(ENDING_LEVELS[0]);
    expect(extractRustLevelNames(newSave, "MAIN_STORYLINE_LEVELS")).toEqual(MAIN_STORYLINE_LEVELS);

    const hubDoors = extractRustLevelNames(rustSource("save_editor.rs"), "HUB_DOOR_LEVELS");
    for (const level of ["L_AfterParty", "LD_WinterPark", "L_B25"]) {
      expect(hubDoors).toContain(level);
    }
  });
});
