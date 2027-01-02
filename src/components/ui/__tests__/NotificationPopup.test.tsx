// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NotificationPopup from "@/components/ui/NotificationPopup";
import { useNotificationStore } from "@/services/notificationService";
import { useI18nStore } from "@/i18n/loader";
import commonPack from "@/i18n/locales/zh-CN/common.json";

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

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function pointer(target: Element, type: string, init: Record<string, unknown> = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const values = {
    pointerId: 1,
    pointerType: "mouse",
    button: 0,
    clientX: 0,
    clientY: 0,
    timeStamp: performance.now(),
    ...init,
  };
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(event, key, { configurable: true, value });
  }
  act(() => {
    target.dispatchEvent(event);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  useI18nStore.setState({ locale: "zh-CN", messages: { "zh-CN": commonPack } });
  useNotificationStore.setState({ items: [] });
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
  useNotificationStore.setState({ items: [] });
  vi.useRealTimers();
});

describe("NotificationPopup", () => {
  it("renders concise tonal banners on radius tokens without keyframe animations", () => {
    const onAction = vi.fn();
    render(<NotificationPopup />);
    act(() => {
      useNotificationStore.getState().add({
        message: "已移到回收站",
        type: "success",
        duration: 0,
        actions: [{ text: "撤销", onClick: onAction }],
      });
    });
    advance(900);

    const card = document.querySelector<HTMLElement>("[data-toast-card]")!;
    expect(card).not.toBeNull();
    expect(card.className).toContain("rounded-surface");
    expect(card.className).not.toContain("animate-[");
    expect(Number(card.style.opacity)).toBeGreaterThan(0.99);
    expect(card.textContent?.trim()).toBe("已移到回收站撤销");

    const actionButton = Array.from(card.querySelectorAll("button")).find((b) => b.textContent === "撤销")!;
    expect(actionButton.className).toContain("rounded-control");
    const stack = document.querySelector<HTMLElement>("[data-toast-stack]")!;
    expect(stack.style.top).toBe("68px");

    act(() => {
      actionButton.click();
    });
    expect(onAction).toHaveBeenCalledTimes(1);
    advance(1500);
    expect(document.querySelector("[data-toast-card]")).toBeNull();
  });

  it("reverses mid-exit from the exact current frame when the same prompt fires again", () => {
    const onClose = vi.fn();
    render(<NotificationPopup />);
    act(() => {
      useNotificationStore.getState().add({ message: "网络异常", type: "error", duration: 0, onClose });
    });
    advance(900);
    const card = document.querySelector<HTMLElement>("[data-toast-card]")!;
    const closeButton = card.querySelector<HTMLButtonElement>(`button[aria-label="关闭"]`)!;

    act(() => {
      closeButton.click();
    });
    advance(80);
    expect(card.parentElement?.getAttribute("data-closing")).toBe("true");
    const opacityMidExit = Number(card.style.opacity);
    expect(opacityMidExit).toBeGreaterThan(0.05);
    expect(opacityMidExit).toBeLessThan(0.98);
    const transformBeforeReopen = card.style.transform;

    act(() => {
      useNotificationStore.getState().add({ message: "网络异常", type: "error", duration: 0 });
    });
    expect(card.parentElement?.getAttribute("data-closing")).toBe("false");
    expect(card.style.transform).toBe(transformBeforeReopen);

    advance(1500);
    expect(document.querySelector("[data-toast-card]")).not.toBeNull();
    expect(Number(card.style.opacity)).toBeGreaterThan(0.99);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("pauses auto-dismiss while hovered and resumes remaining time after pointer leaves", () => {
    render(<NotificationPopup />);
    act(() => {
      useNotificationStore.getState().add({ message: "正在复制存档", type: "info", duration: 1000 });
    });
    advance(300);
    const card = document.querySelector<HTMLElement>("[data-toast-card]")!;
    pointer(card, "pointerover", { clientX: 20, clientY: 20 });

    advance(2000);
    expect(useNotificationStore.getState().items[0]?.closing).toBe(false);

    pointer(card, "pointerout", { clientX: 400, clientY: 20 });
    advance(750);
    expect(useNotificationStore.getState().items[0]?.closing).toBe(true);
    advance(1000);
    expect(document.querySelector("[data-toast-card]")).toBeNull();
  });

  it("merges repeated prompts without visual counters and glides siblings closed", () => {
    render(<NotificationPopup />);
    act(() => {
      useNotificationStore.getState().add({ message: "第一条", type: "info", duration: 0 });
      useNotificationStore.getState().add({ message: "第二条", type: "warning", duration: 0 });
    });
    advance(900);
    act(() => {
      useNotificationStore.getState().add({ message: "第二条", type: "warning", duration: 0 });
    });
    advance(100);

    expect(document.querySelectorAll("[data-toast-card]")).toHaveLength(2);
    expect(useNotificationStore.getState().items).toHaveLength(2);
    expect(useNotificationStore.getState().items[1].count).toBe(2);
    expect(document.querySelector("[data-toast-card]")?.textContent).not.toContain("×");

    const olderId = useNotificationStore.getState().items[0].id;
    const olderWrapper = document.querySelector<HTMLElement>(`[data-toast-slot="${olderId}"]`)!;
    const yBefore = Number(olderWrapper.style.transform.match(/translate3d\(0, ([\d.-]+)px/)?.[1]);
    expect(yBefore).toBeGreaterThan(60);

    const newestCard = document.querySelector("[data-toast-card]")!;
    const closeButton = newestCard.querySelector<HTMLButtonElement>(`button[aria-label="关闭"]`)!;
    act(() => {
      closeButton.click();
    });
    advance(80);
    const yDuring = Number(olderWrapper.style.transform.match(/translate3d\(0, ([\d.-]+)px/)?.[1]);
    expect(yDuring).toBeLessThan(yBefore);
    expect(yDuring).toBeGreaterThan(0);

    advance(1500);
    expect(document.querySelectorAll("[data-toast-card]")).toHaveLength(1);
    expect(document.querySelector("[data-toast-card]")?.textContent).toContain("第一条");
  });

  it("dismisses a banner on a horizontal swipe", () => {
    render(<NotificationPopup />);
    act(() => {
      useNotificationStore.getState().add({ message: "模组已安装", type: "success", duration: 0 });
    });
    advance(900);
    const card = document.querySelector<HTMLElement>("[data-toast-card]")!;
    const start = performance.now();
    pointer(card, "pointerdown", { clientX: 200, clientY: 20, timeStamp: start });
    pointer(card, "pointermove", { clientX: 260, clientY: 22, timeStamp: start + 16 });
    advance(32);
    pointer(card, "pointermove", { clientX: 310, clientY: 22, timeStamp: start + 48 });
    advance(32);
    pointer(card, "pointerup", { clientX: 310, clientY: 22, timeStamp: start + 80 });

    expect(useNotificationStore.getState().items[0]?.closing).toBe(true);
    advance(1500);
    expect(document.querySelector("[data-toast-card]")).toBeNull();
  });
});
