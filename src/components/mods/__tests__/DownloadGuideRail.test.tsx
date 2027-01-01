// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DownloadGuideRail from "@/components/mods/DownloadGuideRail";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/i18n/loader", () => ({
  useI18n: () => ({
    t: (key: string) =>
      ({
        "mods.nexus.download.title": "下载模组",
        "mods.nexus.download.stepLoginTitle": "登录 Nexus",
        "mods.nexus.download.stepLoginDone": "已登录",
        "mods.nexus.download.stepLoginTodo": "未登录",
        "mods.nexus.download.stepLoginChecking": "检测中",
        "mods.nexus.download.stepLoginHint": "在页面登录",
        "mods.nexus.download.stepSlowTitle": "点 Slow download",
        "mods.nexus.download.stepManualHint": "手动点击",
        "mods.nexus.download.stepSaveTitle": "自动保存",
        "mods.nexus.download.openFolder": "打开文件夹",
        "mods.nexus.download.saveLocationFallback": "下载\\ETB Mods",
      })[key] ?? key,
  }),
}));

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("DownloadGuideRail", () => {
  it("keeps the three steps compact and surfaces live status and save target", () => {
    act(() => {
      root.render(
        <DownloadGuideRail
          loggedIn={true}
          started={false}
          downloading={false}
          completed={false}
          failed={false}
          downloadDir="C:\\Users\\test\\Downloads\\ETB Mods"
          onOpenFolder={() => {}}
        />,
      );
    });
    expect(host.textContent).toContain("登录 Nexus");
    expect(host.textContent).toContain("已登录");
    expect(host.textContent).toContain("点 Slow download");
    expect(host.textContent).toContain("自动保存");
    expect(host.textContent).toContain("Downloads\\ETB Mods");
    expect(host.querySelector("[data-guide-capsule]")?.getAttribute("data-active-index")).toBe("1");

    const openButton = host.querySelector("button");
    expect(openButton?.getAttribute("aria-label")).toBe("打开文件夹");
  });

  it("hints signing in without extra paragraphs and opens the folder from step three", () => {
    const onOpenFolder = vi.fn();
    act(() => {
      root.render(
        <DownloadGuideRail
          loggedIn={false}
          started={false}
          downloading={false}
          completed={false}
          failed={false}
          downloadDir=""
          onOpenFolder={onOpenFolder}
        />,
      );
    });
    expect(host.textContent).toContain("未登录");
    expect(host.querySelector('[data-tone="active"]')?.getAttribute("title")).toBe("在页面登录");
    expect(host.querySelector("[data-guide-capsule]")?.getAttribute("data-active-index")).toBe("0");

    act(() => {
      host.querySelector("button")?.click();
    });
    expect(onOpenFolder).toHaveBeenCalledTimes(1);
  });
});
