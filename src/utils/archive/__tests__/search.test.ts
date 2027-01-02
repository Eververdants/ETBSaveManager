import { describe, expect, it } from "vitest";
import type { ArchiveData } from "@/types";
import { scoreArchiveMatch, searchArchives, splitHighlightSegments } from "@/utils/archive/search";

function archive(id: number, overrides: Partial<ArchiveData> = {}): ArchiveData {
  return {
    id,
    name: `Save${id}`,
    displayName: null,
    currentLevel: "Level0",
    gameMode: "multiplayer",
    archiveDifficulty: "normal",
    actualDifficulty: "normal",
    isVisible: true,
    path: `/saves/${id}`,
    date: new Date(2026, 0, id).toISOString(),
    ...overrides,
  };
}

const labels = (a: ArchiveData) => ({
  levelName: a.currentLevel === "Level0" ? "第0层" : a.currentLevel,
  difficulty: a.archiveDifficulty === "hard" ? "困难" : "普通",
  difficultyLong: a.archiveDifficulty === "hard" ? "困难难度" : "普通难度",
  visibility: a.isVisible ? "可见" : "隐藏",
});

describe("archiveSearch", () => {
  it("matches all space-separated tokens across localized level and difficulty labels", () => {
    const target = archive(1, { displayName: "探险记录", archiveDifficulty: "hard" });
    const other = archive(2, { displayName: "日常", currentLevel: "Hotel", archiveDifficulty: "hard" });

    expect(searchArchives([other, target], "困难 第0层", labels)).toEqual([target]);
    expect(scoreArchiveMatch(target, ["探险", "噩梦"], labels(target))).toBeNull();
  });

  it("supports visibility tokens and ranks title prefixes above level matches", () => {
    const prefix = archive(1, { name: "hotel-run", currentLevel: "Hotel" });
    const levelOnly = archive(2, { name: "run-notes", currentLevel: "Hotel", isVisible: false });
    const hiddenMatch = searchArchives([prefix, levelOnly], "隐藏", labels);

    expect(hiddenMatch).toEqual([levelOnly]);
    expect(searchArchives([levelOnly, prefix], "hotel", labels)[0]).toBe(prefix);
  });

  it("sorts an empty query by most recently saved and limits the result count", () => {
    const list = [archive(1), archive(3), archive(2)];
    expect(searchArchives(list, "   ", labels, 2).map((item) => item.id)).toEqual([3, 2]);
  });

  it("keeps input order for fully tied saves and never mutates the source list", () => {
    const sameDay = "2026-02-01T00:00:00.000Z";
    const first = archive(1, { name: "same-save", date: sameDay });
    const second = archive(2, { name: "same-save", date: sameDay });
    const list = [first, second];

    expect(searchArchives(list, "", labels).map((item) => item.id)).toEqual([1, 2]);
    expect(list.map((item) => item.id)).toEqual([1, 2]);
  });

  it("ranks by match score before save time", () => {
    const recentWeak = archive(1, { name: "run-hot", currentLevel: "Hotel", date: "2026-03-01T00:00:00.000Z" });
    const olderStrong = archive(2, { name: "hotel-run", date: "2026-01-01T00:00:00.000Z" });

    expect(searchArchives([recentWeak, olderStrong], "hotel", labels).map((item) => item.id)).toEqual([2, 1]);
  });

  it("highlights literal matches case-insensitively and handles overlapping tokens", () => {
    const parts = splitHighlightSegments("Hotel Party", "party hot");
    expect(parts.filter((p) => p.matched).map((p) => p.text)).toEqual(["Hot", "Party"]);
    expect(parts.map((p) => p.text).join("")).toBe("Hotel Party");
  });
});
