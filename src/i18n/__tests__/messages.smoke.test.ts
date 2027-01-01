import { beforeAll, describe, expect, it } from "vitest";
import { createI18nInstance, t, useI18nStore } from "@/i18n/loader";
import zhCN from "@/i18n/locales/zh-CN/index";
import zhTW from "@/i18n/locales/zh-TW/index";
import enUS from "@/i18n/locales/en-US/index";

// Regression guard for the delete/visibility toast bug: keys must resolve in
// every locale instead of rendering the raw key string.
beforeAll(async () => {
  await createI18nInstance();
  useI18nStore.setState({
    locale: "zh-CN",
    messages: { "zh-CN": zhCN, "zh-TW": zhTW, "en-US": enUS },
  });
});

const ACTION_KEYS: Array<[string, Record<string, unknown> | undefined]> = [
  ["archive.actions.deleteSuccess", { name: "demo", count: 1 }],
  ["archive.actions.deleteFailed", { error: "e" }],
  ["archive.actions.toggleVisibilityFailed", { error: "e" }],
  ["archive.actions.openFolderFailed", undefined],
  ["archive.actions.batchDeleteSuccess", { count: 2 }],
  ["archive.actions.batchDeleteComplete", { success: 1, failed: 1 }],
  ["trash.searchPlaceholder", undefined],
  ["trash.sortSize", undefined],
  ["trash.metaLabel", { count: 2, size: "1 MB" }],
  ["titlebar.searchTrash", undefined],
  ["trash.batch.restoreSuccess", { count: 2 }],
  ["trash.batch.restorePartial", { success: 1, failed: 1 }],
  ["trash.batch.restoreDescription", { count: 2 }],
  ["trash.batch.restoreOneDescription", { name: "demo" }],
  ["trash.batch.deleteTitle", undefined],
  ["trash.batch.deleteMessage", { count: 2 }],
  ["trash.batch.deleteSuccess", { count: 2 }],
  ["trash.batch.deletePartial", { success: 1, failed: 1 }],
  ["trash.batch.conflictTitle", undefined],
  ["trash.batch.conflictMessage", { count: 2 }],
  ["trash.batch.conflictDescription", undefined],
  ["trash.batch.overwriteConfirm", undefined],
  ["trash.batch.keepInTrash", undefined],
];

describe("i18n keys used by archive actions", () => {
  it("resolve in every locale instead of returning the raw key", () => {
    for (const locale of ["zh-CN", "zh-TW", "en-US"]) {
      useI18nStore.setState({ locale });
      for (const [key, params] of ACTION_KEYS) {
        const text = t(key, params ?? {});
        expect(text, `${locale}: ${key} returned raw key`).not.toBe(key);
        expect(text.length, `${locale}: ${key} resolved empty`).toBeGreaterThan(0);
      }
    }
  });

  it("keeps confirmModal delete dialog keys resolvable", () => {
    useI18nStore.setState({ locale: "zh-CN" });
    expect(t("confirmModal.deleteArchiveTitle")).not.toBe("confirmModal.deleteArchiveTitle");
    for (const locale of ["zh-CN", "zh-TW", "en-US"]) {
      useI18nStore.setState({ locale });
      for (const key of ["confirmModal.moveToTrash", "confirmModal.selectedCount"]) {
        expect(t(key, { count: 3 })).not.toBe(key);
      }
    }
  });
});
