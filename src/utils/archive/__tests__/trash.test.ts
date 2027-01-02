import { describe, expect, it, vi } from "vitest";
import type { TrashedArchive } from "@/domain/archive/models";
import { compactTrashDate, deleteTrashItems, filterTrashArchives, restoreTrashItems } from "@/utils/archive/trash";

function item(id: number, overrides: Partial<TrashedArchive> = {}): TrashedArchive {
  return {
    id,
    name: `Save ${id}`,
    difficulty: "Normal",
    mode: "Multiplayer",
    date: "2026-12-20",
    path: `C:/Temp/Trash/Save${id}.sav.trash`,
    originalPath: `C:/Saves/MP_Save${id}_Normal.sav`,
    fileSize: id * 1024,
    ...overrides,
  };
}

describe("filterTrashArchives", () => {
  const items = [
    item(1, { name: "Alpha", difficulty: "Easy", originalPath: "D:/Saves/MP_Alpha_Easy.sav" }),
    item(2, { name: "Beta", difficulty: "Hard", originalPath: "D:/Saves/MP_Beta_Hard.sav", fileSize: 99_999 }),
    item(3, { name: "Gamma", difficulty: "Easy", originalPath: "D:/Saves/SpecialName.sav" }),
  ];

  it("matches name or original filename case-insensitively and normalizes difficulty", () => {
    expect(filterTrashArchives(items, { query: "beta", difficulty: "", sortBy: "recent" }).map((x) => x.id)).toEqual([
      2,
    ]);
    expect(
      filterTrashArchives(items, { query: "specialname", difficulty: "", sortBy: "recent" }).map((x) => x.id),
    ).toEqual([3]);
    expect(filterTrashArchives(items, { query: "a", difficulty: "EASY", sortBy: "recent" }).map((x) => x.id)).toEqual([
      1, 3,
    ]);
  });

  it("sorts by name or size without mutating input order", () => {
    const before = items.map((x) => x.id);
    expect(filterTrashArchives(items, { query: "", difficulty: "", sortBy: "size" }).map((x) => x.id)).toEqual([
      2, 3, 1,
    ]);
    expect(
      filterTrashArchives(items, { query: "", difficulty: "", sortBy: "name", locale: "en-US" }).map((x) => x.name),
    ).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(items.map((x) => x.id)).toEqual(before);
  });
});

describe("compactTrashDate", () => {
  const now = new Date(2026, 11, 27, 12);

  it("handles local YYYY-MM-DD boundaries and invalid input", () => {
    expect(compactTrashDate("2026-12-27", "zh-CN", "今天", "昨天", now)).toBe("今天");
    expect(compactTrashDate("2026-12-26", "zh-CN", "今天", "昨天", now)).toBe("昨天");
    expect(compactTrashDate("2025-01-02", "en-US", "Today", "Yesterday", now)).toContain("2025");
    expect(compactTrashDate("not-a-date", "en-US", "Today", "Yesterday", now)).toBe("");
  });
});

describe("trash batch runners", () => {
  it("continues after conflicts, rejections and failures, and reports progress per item", async () => {
    const targets = [item(1), item(2), item(3), item(4)];
    const onSettled = vi.fn();
    const restoreFn = vi.fn(async (path: string, overwrite: boolean) => {
      if (path.includes("Save2") && !overwrite) return { success: false, errorType: "duplicate_name" };
      if (path.includes("Save3")) throw new Error("io");
      if (path.includes("Save4") && !overwrite) return { success: false };
      return { success: true };
    });

    const result = await restoreTrashItems(targets, restoreFn, { onSettled });
    expect(result.succeeded.map((x) => x.id)).toEqual([1]);
    expect(result.conflicts.map((x) => x.id)).toEqual([2]);
    expect(result.failed.map((x) => x.id)).toEqual([3, 4]);
    expect(onSettled).toHaveBeenNthCalledWith(4, targets[3], "failed", 4);

    const overwriteResult = await restoreTrashItems(result.conflicts, restoreFn, { overwrite: true });
    expect(overwriteResult.succeeded.map((x) => x.id)).toEqual([2]);
  });

  it("collects delete successes and failures without losing order", async () => {
    const targets = [item(1), item(2), item(3)];
    const result = await deleteTrashItems(targets, async (path) => ({ success: !path.includes("Save2") }));
    expect(result.succeeded.map((x) => x.id)).toEqual([1, 3]);
    expect(result.failed.map((x) => x.id)).toEqual([2]);
  });
});
