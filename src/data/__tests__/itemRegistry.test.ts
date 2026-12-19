import { describe, expect, it } from "vitest";
import { AVAILABLE_ITEMS, ITEM_ENGLISH_NAMES } from "@/composables/useInventoryItemSelector";
import { ITEM_ID_BY_NAME } from "@/utils/itemIdMap";
import { getItemImageFile } from "@/utils/itemImage";
import { getPinyinTexts } from "@/utils/pinyinMap";
import zhCN from "@/i18n/locales/zh-CN/inventory.json";
import zhTW from "@/i18n/locales/zh-TW/inventory.json";
import enUS from "@/i18n/locales/en-US/inventory.json";

const itemIcons = import.meta.glob("../../../public/icons/ETB_UI/*.png", { eager: true });
const rustSources = import.meta.glob("../../../src-tauri/src/*.rs", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;

/** Extract the (id, name) pairs from save_shared.rs ITEM_MAP. */
function extractRustItemMap(): Array<[number, string]> {
  const entry = Object.entries(rustSources).find(([path]) => path.endsWith("/save_shared.rs"));
  if (!entry) throw new Error("missing Rust source: save_shared.rs");
  const block = entry[1].match(/const ITEM_MAP[^=]*=\s*&\[([\s\S]*?)\];/);
  if (!block) throw new Error("table not found: ITEM_MAP");
  return [...block[1].matchAll(/\((\d+),\s*"([^"]+)"\)/g)].map((m) => [Number(m[1]), m[2]]);
}

describe("item registry consistency", () => {
  it("gives every selectable item a translation, icon, English name and pinyin", () => {
    const locales: Array<[string, Record<string, string>]> = [
      ["zh-CN", zhCN.items],
      ["zh-TW", zhTW.items],
      ["en-US", enUS.items],
    ];
    for (const item of AVAILABLE_ITEMS) {
      for (const [locale, messages] of locales) {
        expect(messages[item.id], `${locale} missing inventory.items.${item.id}`).toBeTruthy();
      }
      expect(ITEM_ENGLISH_NAMES[item.id], `missing English name for ${item.id}`).toBeTruthy();
      expect(getPinyinTexts(item.id).length, `missing pinyin for ${item.id}`).toBeGreaterThan(0);
      expect(ITEM_ID_BY_NAME[item.id], `missing item id for ${item.id}`).toBeTypeOf("number");

      for (const icon of [item.image, getItemImageFile(item.id)]) {
        expect(icon, `missing icon reference for ${item.id}`).toBeTruthy();
        const iconKey = Object.keys(itemIcons).find((p) => p.endsWith(`/icons/ETB_UI/${icon}`));
        expect(iconKey, `missing icon file for ${item.id}: ${icon}`).toBeTruthy();
      }
    }
  });

  it("includes the Afterparty update items", () => {
    const ids = AVAILABLE_ITEMS.map((item) => item.id);
    for (const id of [
      "SnowBall",
      "Crampon",
      "VestLight",
      "BirdSeed",
      "AudioFrequencyDevice",
      "FirePit_Page_Barn",
      "FirePit_Page_Farm",
      "FirePit_Page_FirePlace",
      "FirePit_Page_Forest",
      "FirePit_Page_GasStation",
      "FirePit_Page_Lightfield",
      "FirePit_Page_Maze",
    ]) {
      expect(ids, `missing item ${id}`).toContain(id);
    }
  });

  it("keeps the frontend item id map in sync with Rust ITEM_MAP", () => {
    const rustItems = extractRustItemMap();
    expect(rustItems.length).toBe(Object.keys(ITEM_ID_BY_NAME).length);
    for (const [id, name] of rustItems) {
      expect(ITEM_ID_BY_NAME[name], `frontend missing ${name}`).toBe(id);
    }
  });
});
