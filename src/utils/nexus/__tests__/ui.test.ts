import { describe, expect, it } from "vitest";
import { extractModErrorMessage, resolveGuideActiveIndex, resolveGuideTones } from "@/utils/nexus/ui";

describe("download guide state", () => {
  it("walks through login, manual click and auto-save without skipping gates", () => {
    const waiting = resolveGuideTones({
      loginDone: false,
      started: false,
      downloading: false,
      completed: false,
      failed: false,
    });
    expect(waiting).toEqual(["active", "pending", "pending"]);
    expect(resolveGuideActiveIndex(waiting)).toBe(0);

    const ready = resolveGuideTones({
      loginDone: true,
      started: false,
      downloading: false,
      completed: false,
      failed: false,
    });
    expect(ready).toEqual(["done", "active", "pending"]);
    expect(resolveGuideActiveIndex(ready)).toBe(1);

    const downloading = resolveGuideTones({
      loginDone: true,
      started: true,
      downloading: true,
      completed: false,
      failed: false,
    });
    expect(downloading).toEqual(["done", "done", "active"]);
    expect(resolveGuideActiveIndex(downloading)).toBe(2);
  });

  it("settles on the final row for completion or failure", () => {
    const done = resolveGuideTones({
      loginDone: true,
      started: true,
      downloading: false,
      completed: true,
      failed: false,
    });
    expect(done[2]).toBe("done");
    expect(resolveGuideActiveIndex(done)).toBe(2);

    const failed = resolveGuideTones({
      loginDone: true,
      started: true,
      downloading: false,
      completed: false,
      failed: true,
    });
    expect(failed[2]).toBe("error");
    expect(resolveGuideActiveIndex(failed)).toBe(2);
  });
});

describe("mods UI helpers", () => {
  it("reads Tauri serialized AppError messages instead of stringifying the object", () => {
    expect(extractModErrorMessage({ type: "validation", message: "ue4ss-not-installed" })).toBe("ue4ss-not-installed");
    expect(extractModErrorMessage("plain")).toBe("plain");
    expect(extractModErrorMessage(new Error("boom"))).toBe("boom");
  });
});
