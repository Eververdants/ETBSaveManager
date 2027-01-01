// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MODAL_EXIT_MS } from "@/components/layout/chromeLayout";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

let container: HTMLDivElement;
let root: Root;

function render(element: ReactElement) {
  act(() => {
    root.render(element);
  });
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("ConfirmModal", () => {
  it("renders a compact preview without redundant question or metadata labels and focuses Cancel", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmModal
        show
        title="删除存档"
        preview={{ title: "My Save", subtitle: "Level 0", image: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" }}
        type="danger"
        confirmText="移到回收站"
        cancelText="取消"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    const dialog = document.querySelector<HTMLElement>('[role="alertdialog"]');
    expect(dialog).not.toBeNull();
    expect(document.querySelector(".modal-overlay")?.getAttribute("data-state")).toBe("open");
    expect(dialog?.querySelectorAll("dt, dd")).toHaveLength(0);
    expect(dialog?.textContent).not.toContain("确定要删除");

    const buttons = Array.from(dialog!.querySelectorAll("button"));
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(["取消", "移到回收站"]);
    expect(document.activeElement).toBe(buttons[0]);

    act(() => {
      buttons[1].click();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("stays mounted through exit and reverses cleanly if reopened mid-exit", () => {
    vi.useFakeTimers();
    const props = {
      title: "删除存档",
      confirmText: "移到回收站",
      cancelText: "取消",
      onConfirm: vi.fn(),
      onCancel: vi.fn(),
    };
    render(<ConfirmModal {...props} show />);
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();

    render(<ConfirmModal {...props} show={false} />);
    expect(document.querySelector(".modal-overlay")?.getAttribute("data-state")).toBe("closed");
    act(() => {
      vi.advanceTimersByTime(MODAL_EXIT_MS - 40);
    });
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();

    render(<ConfirmModal {...props} show />);
    expect(document.querySelector(".modal-overlay")?.getAttribute("data-state")).toBe("open");
    act(() => {
      vi.advanceTimersByTime(MODAL_EXIT_MS * 3);
    });
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();

    render(<ConfirmModal {...props} show={false} />);
    act(() => {
      vi.advanceTimersByTime(MODAL_EXIT_MS);
    });
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it("freezes preview content through exit when caller clears target immediately, and swaps on mid-exit reopen", () => {
    vi.useFakeTimers();
    const base = {
      title: "删除存档",
      confirmText: "移到回收站",
      cancelText: "取消",
      type: "danger" as const,
      onConfirm: vi.fn(),
      onCancel: vi.fn(),
    };
    render(
      <ConfirmModal
        {...base}
        show
        preview={{ title: "My Save", subtitle: "Level 0", image: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" }}
      />,
    );
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("My Save");

    // Parent clears target state in the exact same render that closes the dialog.
    render(<ConfirmModal {...base} show={false} preview={null} />);
    expect(document.querySelector(".modal-overlay")?.getAttribute("data-state")).toBe("closed");

    act(() => {
      vi.advanceTimersByTime(MODAL_EXIT_MS - 10);
    });
    const duringExit = document.querySelector('[role="alertdialog"]');
    expect(duringExit).not.toBeNull();
    expect(duringExit?.textContent).toContain("My Save");
    expect(duringExit?.textContent).toContain("Level 0");
    expect(duringExit?.querySelectorAll("img")).toHaveLength(1);

    // Mid-exit reopen for a different target swaps content immediately.
    render(
      <ConfirmModal
        {...base}
        show
        preview={{ title: "Other Save", subtitle: "Level 1", image: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" }}
      />,
    );
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("Other Save");
    expect(document.querySelector('[role="alertdialog"]')?.textContent).not.toContain("My Save");

    render(<ConfirmModal {...base} show={false} preview={null} />);
    act(() => {
      vi.advanceTimersByTime(MODAL_EXIT_MS);
    });
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it("handles Escape, loading guard, and Tab wrapping", () => {
    const onCancel = vi.fn();
    const base = {
      title: "彻底删除",
      confirmText: "彻底删除",
      cancelText: "取消",
      onConfirm: vi.fn(),
      onCancel,
    };
    render(<ConfirmModal {...base} show />);

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(onCancel).toHaveBeenCalledTimes(1);

    render(<ConfirmModal {...base} show loading />);
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(onCancel).toHaveBeenCalledTimes(1);

    const dialog = document.querySelector('[role="alertdialog"]')!;
    const buttons = Array.from(dialog.querySelectorAll("button"));
    act(() => {
      (buttons[0] as HTMLButtonElement).disabled = false;
      buttons[1].focus();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(buttons[0]);
  });
});
