import { describe, expect, it } from "vitest";
import releaseNotesZhCN from "@/i18n/locales/release-notes.zh-CN.json";
import releaseNotesZhTW from "@/i18n/locales/release-notes.zh-TW.json";
import releaseNotesEnUS from "@/i18n/locales/release-notes.en-US.json";
import { parseReleaseNotes } from "@/utils/releaseNotes";

describe("parseReleaseNotes", () => {
  it("reads the bundled categories payload for all locales", () => {
    for (const raw of [releaseNotesZhCN, releaseNotesZhTW, releaseNotesEnUS]) {
      const parsed = parseReleaseNotes(raw);
      expect(parsed.version).toBe("3.5.0-Beta-1");
      expect(parsed.date).toBe("2027-01-01");
      expect(parsed.title.length).toBeGreaterThan(0);
      expect(parsed.groups.map((group) => group.key)).toEqual([
        "newFeatures",
        "improvements",
        "bugFixes",
        "performance",
      ]);
      const categories = raw.categories as Record<string, string[]>;
      for (const group of parsed.groups) {
        expect(group.labelKey).toBe(`categories.${group.key}`);
        expect(group.fallbackLabel).toBe(group.key);
        expect(group.items).toEqual(categories[group.key]);
      }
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
