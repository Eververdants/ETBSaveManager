// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TrashSearch from "@/components/trash/TrashSearch";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

Object.defineProperty(window, "matchMedia", {
  configurable: true,
  value: () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }),
});

let container: HTMLDivElement;
let root: Root;

function render(element: ReactElement) {
  act(() => {
    root.render(element);
  });
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const advance = async (ms: number) => {
  await act(async () => {
    await sleep(ms);
  });
};

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

describe("TrashSearch interruptible morph", () => {
  it("retargets width from the live frame and never changes its radius tier", async () => {
    render(<TrashSearch query="" onQueryChange={vi.fn()} difficulty="" onDifficultyChange={vi.fn()} />);

    const trigger = container.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
    const surface = trigger.parentElement as HTMLDivElement;
    const initialClasses = surface.className;
    expect(initialClasses).toContain("rounded-control");
    expect(Number.parseFloat(surface.style.width)).toBe(32);

    act(() => trigger.click());
    await advance(85);
    const widthDuringOpen = Number.parseFloat(surface.style.width);
    expect(widthDuringOpen).toBeGreaterThan(32);
    expect(widthDuringOpen).toBeLessThan(248);

    const input = container.querySelector("input")!;
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    await advance(70);
    const widthDuringClose = Number.parseFloat(surface.style.width);
    expect(widthDuringClose).toBeLessThan(widthDuringOpen);
    expect(widthDuringClose).toBeGreaterThan(32);

    act(() => trigger.click());
    await advance(70);
    const widthReversed = Number.parseFloat(surface.style.width);
    expect(widthReversed).toBeGreaterThan(widthDuringClose);

    await advance(450);
    expect(Number.parseFloat(surface.style.width)).toBeCloseTo(248, 0);
    expect(surface.className).toBe(initialClasses);

    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    await advance(450);
    expect(Number.parseFloat(surface.style.width)).toBeCloseTo(32, 0);
    expect(surface.className).toBe(initialClasses);
  });
});
