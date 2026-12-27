import { describe, expect, it } from "vitest";
import { extractModErrorMessage, formatModVersion, resolveModErrorMessage } from "@/utils/modsUi";

const t = (key: string, params?: Record<string, unknown>) => (params?.error ? `${key}:${String(params.error)}` : key);

describe("mods UI helpers", () => {
  it("reads Tauri serialized AppError messages instead of stringifying the object", () => {
    expect(extractModErrorMessage({ type: "validation", message: "ue4ss-not-installed" })).toBe("ue4ss-not-installed");
  });

  it("maps backend path reason codes and validation codes to locale keys", () => {
    expect(resolveModErrorMessage({ type: "validation", message: "path-not-found" }, t)).toBe(
      "mods.gamePath.invalidPathNotFound",
    );
    expect(resolveModErrorMessage("Validation error: not-a-game-root", t)).toBe("mods.gamePath.invalidNotGameRoot");
    expect(resolveModErrorMessage("io: permission-denied", t)).toBe("mods.errors.permissionDenied");
    expect(resolveModErrorMessage("ue4ss-not-installed", t)).toBe("mods.errors.ue4ssNotInstalled");
  });

  it("formats release tags with one v prefix", () => {
    expect(formatModVersion("1.3.0")).toBe("v1.3.0");
    expect(formatModVersion("v2.0.1")).toBe("v2.0.1");
    expect(formatModVersion("")).toBeNull();
    expect(formatModVersion(null)).toBeNull();
  });
});
