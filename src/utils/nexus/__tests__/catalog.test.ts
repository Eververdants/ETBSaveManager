import { describe, expect, it } from "vitest";
import type { NexusMod } from "@/services/mods/nexusService";
import { collectNexusTagOptions, filterNexusMods, primaryNexusTag } from "@/utils/nexus/catalog";

function mod(overrides: Partial<NexusMod> & Pick<NexusMod, "mod_id" | "name">): NexusMod {
  return {
    author: null,
    version: null,
    summary: null,
    downloads: 0,
    endorsements: 0,
    created_at: null,
    updated_at: null,
    updated_ts: 0,
    cover_url: null,
    category: null,
    tags: [],
    direct_download: false,
    page_url: "",
    ...overrides,
  };
}

describe("filterNexusMods", () => {
  const catalog = [
    mod({ mod_id: 1, name: "Alpha Loader", author: "Myth", downloads: 50, updated_ts: 10, summary: "Mod loader" }),
    mod({
      mod_id: 2,
      name: "Lobby Plus",
      author: "Reo",
      downloads: 200,
      endorsements: 4,
      updated_ts: 30,
      tags: ["Gameplay"],
      summary: "More players in a lobby",
    }),
    mod({
      mod_id: 3,
      name: "Chinese UI",
      downloads: 200,
      endorsements: 9,
      updated_ts: 20,
      tags: ["User Interface", "Chinese"],
    }),
  ];

  it("matches every whitespace-separated token across name, author and summary", () => {
    expect(filterNexusMods(catalog, { query: "lobby players" }).map((m) => m.mod_id)).toEqual([2]);
    expect(filterNexusMods(catalog, { query: "myth loader" }).map((m) => m.mod_id)).toEqual([1]);
    expect(filterNexusMods(catalog, { query: "alpha missing" })).toEqual([]);
  });

  it("combines tag and favorite filters and never mutates the source array", () => {
    const before = catalog.map((m) => m.mod_id);
    const result = filterNexusMods(catalog, {
      tag: "Gameplay",
      favoritesOnly: true,
      favorites: [2, 3],
      sort: "updated",
    });
    expect(result.map((m) => m.mod_id)).toEqual([2]);
    expect(catalog.map((m) => m.mod_id)).toEqual(before);
  });

  it("sorts by downloads with endorsement tie-break, or by update time", () => {
    expect(filterNexusMods(catalog).map((m) => m.mod_id)).toEqual([3, 2, 1]);
    expect(filterNexusMods(catalog, { sort: "updated" }).map((m) => m.mod_id)).toEqual([2, 3, 1]);
  });
});

describe("tag helpers", () => {
  it("prefers a descriptive tag over a language tag", () => {
    expect(primaryNexusTag(["Chinese", "Textures"])).toBe("Textures");
    expect(primaryNexusTag(["Chinese"])).toBe("Chinese");
    expect(primaryNexusTag([])).toBeNull();
  });

  it("counts unique tags per mod and orders by frequency", () => {
    const options = collectNexusTagOptions(
      [mod({ mod_id: 1, name: "a", tags: ["UI", "UI"] }), mod({ mod_id: 2, name: "b", tags: ["UI", "Gameplay"] })],
      (name) => name,
    );
    expect(options).toEqual([
      { name: "UI", count: 2 },
      { name: "Gameplay", count: 1 },
    ]);
  });
});
