import { describe, expect, it } from "vitest";
import type { NexusFileEntry } from "@/services/mods/nexusService";
import { formatNexusFileSize, mainNexusFile, nexusFilesUrl, sortNexusFiles } from "@/utils/nexus/detail";

function file(overrides: Partial<NexusFileEntry> & Pick<NexusFileEntry, "name">): NexusFileEntry {
  return {
    file_id: 1,
    version: "1.0",
    category: "OPTIONAL",
    size_kb: 1024,
    uploaded_ts: 100,
    downloads: 10,
    ...overrides,
  };
}

describe("sortNexusFiles", () => {
  it("floats MAIN to the top, then orders by upload date, and never mutates input", () => {
    const input = [
      file({ name: "old-main", category: "MAIN", uploaded_ts: 20 }),
      file({ name: "new-extra", category: "OPTIONAL", uploaded_ts: 40 }),
      file({ name: "new-main", category: "MAIN", uploaded_ts: 30 }),
    ];
    const result = sortNexusFiles(input);
    expect(result.map((entry) => entry.name)).toEqual(["new-main", "old-main", "new-extra"]);
    expect(input[0].name).toBe("old-main");
    expect(mainNexusFile(result)?.name).toBe("new-main");
  });

  it("falls back to the newest file when Nexus has no MAIN label", () => {
    const result = sortNexusFiles([file({ name: "a", uploaded_ts: 10 }), file({ name: "b", uploaded_ts: 20 })]);
    expect(mainNexusFile(result)?.name).toBe("b");
    expect(mainNexusFile([])).toBeNull();
  });
});

describe("formatNexusFileSize", () => {
  it("formats KB, MB and GB without noisy decimals", () => {
    expect(formatNexusFileSize(null)).toBe("—");
    expect(formatNexusFileSize(0)).toBe("—");
    expect(formatNexusFileSize(512)).toBe("512 KB");
    expect(formatNexusFileSize(1536)).toBe("1.5 MB");
    expect(formatNexusFileSize(1024 * 24)).toBe("24 MB");
    expect(formatNexusFileSize(1024 * 1024 * 2.5)).toBe("2.5 GB");
  });
});

describe("nexusFilesUrl", () => {
  it("opens the Nexus files tab directly", () => {
    expect(nexusFilesUrl("https://www.nexusmods.com/escapethebackrooms/mods/7")).toBe(
      "https://www.nexusmods.com/escapethebackrooms/mods/7?tab=files",
    );
    expect(nexusFilesUrl("https://example.test/mods/7?x=1")).toBe("https://example.test/mods/7?x=1&tab=files");
  });
});
