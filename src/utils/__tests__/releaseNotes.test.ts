import { describe, expect, it } from "vitest";
import releaseNotesZhCN from "@/i18n/locales/release-notes.zh-CN.json";
import releaseNotesZhTW from "@/i18n/locales/release-notes.zh-TW.json";
import releaseNotesEnUS from "@/i18n/locales/release-notes.en-US.json";
import { parseReleaseNotes } from "@/utils/releaseNotes";

describe("parseReleaseNotes", () => {
  it("reads the bundled categories payload for all locales", () => {
    for (const raw of [releaseNotesZhCN, releaseNotesZhTW, releaseNotesEnUS]) {
      const parsed = parseReleaseNotes(raw);
      expect(parsed.version).toBe("3.4.3");
      expect(parsed.date).toBe("2026-12-19");
      expect(parsed.title.length).toBeGreaterThan(0);
      expect(parsed.groups).toEqual([
        {
          key: "newFeatures",
          labelKey: "categories.newFeatures",
          fallbackLabel: "newFeatures",
          items: raw.categories.newFeatures,
        },
      ]);
    }
  });

  it("keeps legacy sections and notes formats working", () => {
    expect(
      parseReleaseNotes({ version: "v1.2.3", sections: [{ title: "修复", items: ["A", "B"] }] }).groups[0],
    ).toEqual({ key: "修复", labelKey: "", fallbackLabel: "修复", items: ["A", "B"] });
    expect(parseReleaseNotes({ notes: [{ content: "Legacy note" }] }).groups[0].items).toEqual(["Legacy note"]);
  });

  it("returns an empty model for invalid payloads", () => {
    expect(parseReleaseNotes(null).groups).toEqual([]);
    expect(parseReleaseNotes({ categories: {} }).groups).toEqual([]);
  });
});
