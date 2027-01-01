import { describe, expect, it } from "vitest";
import { extractModErrorMessage } from "@/utils/modsUi";

describe("mods UI helpers", () => {
  it("reads Tauri serialized AppError messages instead of stringifying the object", () => {
    expect(extractModErrorMessage({ type: "validation", message: "ue4ss-not-installed" })).toBe("ue4ss-not-installed");
    expect(extractModErrorMessage("plain")).toBe("plain");
    expect(extractModErrorMessage(new Error("boom"))).toBe("boom");
  });
});
