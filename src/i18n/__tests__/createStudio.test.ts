import { describe, expect, it } from "vitest";
import zhCNPack from "@/i18n/locales/zh-CN/create.json";
import zhTWPack from "@/i18n/locales/zh-TW/create.json";
import enUSPack from "@/i18n/locales/en-US/create.json";

const zhCN = zhCNPack.createStudio;
const zhTW = zhTWPack.createStudio;
const enUS = enUSPack.createStudio;

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (!value || typeof value !== "object") return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("createStudio locale parity", () => {
  it("exposes identical key sets and non-empty strings in all bundled locales", () => {
    const expected = flattenKeys(zhCN).sort();
    for (const pack of [zhTW, enUS]) {
      expect(flattenKeys(pack).sort()).toEqual(expected);
      expect(Object.values(flatten(pack)).every((s) => s.trim().length > 0)).toBe(true);
    }
  });
});

function flatten(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (!value || typeof value !== "object") return [];
  return Object.values(value).flatMap(flatten);
}
