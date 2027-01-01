import { describe, expect, it } from "vitest";
import zhCN from "@/i18n/locales/zh-CN/createStudio.json";
import zhTW from "@/i18n/locales/zh-TW/createStudio.json";
import enUS from "@/i18n/locales/en-US/createStudio.json";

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
