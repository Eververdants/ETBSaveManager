import { describe, expect, it } from "vitest";
import { layoutToastStack, shouldDismissSwipe, TOAST_GAP } from "@/utils/ui/toastLayout";

describe("layoutToastStack", () => {
  it("stacks active banners on the 4px grid using measured heights", () => {
    const heights = new Map([
      ["new", 72],
      ["old", 96],
    ]);
    const result = layoutToastStack([{ id: "new" }, { id: "old" }], heights);
    expect(result.positions.get("new")).toBe(0);
    expect(result.positions.get("old")).toBe(72 + TOAST_GAP);
    expect(result.height).toBe(72 + TOAST_GAP + 96);
    expect(result.height % 4).toBe(0);
  });

  it("closes the gap for siblings immediately while a closing banner keeps its place", () => {
    const heights = new Map([
      ["a", 64],
      ["b", 80],
      ["c", 64],
    ]);
    const before = layoutToastStack([{ id: "a" }, { id: "b" }, { id: "c" }], heights);
    const duringExit = layoutToastStack(
      [{ id: "a", closing: true }, { id: "b" }, { id: "c" }],
      heights,
      before.positions,
    );
    expect(duringExit.positions.get("a")).toBe(0);
    expect(duringExit.positions.get("b")).toBe(0);
    expect(duringExit.positions.get("c")).toBe(80 + TOAST_GAP);
    expect(duringExit.height).toBe(80 + TOAST_GAP + 64);

    const after = layoutToastStack([{ id: "b" }, { id: "c" }], heights, duringExit.positions);
    expect(after.positions.get("a")).toBeUndefined();
    expect(after.positions.get("c")).toBe(80 + TOAST_GAP);
  });

  it("falls back to a grid-sized height before measurement", () => {
    const result = layoutToastStack([{ id: "a" }], new Map());
    expect(result.height % 4).toBe(0);
  });
});

describe("shouldDismissSwipe", () => {
  it("dismisses on distance or flick velocity in either horizontal direction", () => {
    expect(shouldDismissSwipe(72, 0)).toBe(true);
    expect(shouldDismissSwipe(-72, 0)).toBe(true);
    expect(shouldDismissSwipe(20, -0.5)).toBe(true);
    expect(shouldDismissSwipe(40, 0.2)).toBe(false);
  });
});
