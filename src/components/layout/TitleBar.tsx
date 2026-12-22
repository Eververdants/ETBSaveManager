import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useAppStore } from "@/stores/appStore";
import { useI18n } from "@/i18n/loader";
import Icon from "@/components/ui/Icon";

export default function TitleBar() {
  const { t } = useI18n();
  const sidebarExpanded = useAppStore((s) => s.sidebarExpanded);
  const [appWindow, setAppWindow] = useState<ReturnType<typeof getCurrentWindow> | null>(null);

  useEffect(() => {
    try {
      setAppWindow(getCurrentWindow());
    } catch {
      setAppWindow(null);
    }
  }, []);

  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement)?.closest(".titlebar-button")) return;
    if (e.buttons === 1 && appWindow) {
      if (e.detail === 2) {
        void appWindow.toggleMaximize().catch(() => {});
      } else {
        void appWindow.startDragging().catch(() => {});
      }
    }
  };

  const styleLeft = sidebarExpanded ? 220 : 70;

  return (
    <div
      id="titlebar"
      data-tauri-drag-region
      onMouseDown={handleMouseDown}
      className="fixed top-0 right-0 z-[100] flex h-[38px] items-center justify-between border-b border-line bg-titlebar backdrop-blur-2xl transition-[left] duration-300"
      style={{ left: styleLeft }}
    >
      <div
        data-tauri-drag-region
        className="flex h-full items-center px-4 text-[13px] font-semibold tracking-wide text-fg"
      >
        {t("app.name")}
      </div>
      <div className="flex h-full items-stretch">
        <button
          type="button"
          className="titlebar-button flex w-11 items-center justify-center text-fg-secondary transition hover:bg-surface-hover"
          onClick={() => void appWindow?.minimize().catch(() => {})}
          aria-label="Minimize"
        >
          <Icon icon={["fas", "minus"]} className="h-3 w-3" />
        </button>
        <button
          type="button"
          className="titlebar-button flex w-11 items-center justify-center text-fg-secondary transition hover:bg-surface-hover"
          onClick={() => void appWindow?.toggleMaximize().catch(() => {})}
          aria-label="Maximize"
        >
          <Icon icon={["fas", "window-maximize"]} className="h-3 w-3" />
        </button>
        <button
          type="button"
          className="titlebar-button flex w-11 items-center justify-center text-fg-secondary transition hover:bg-[#e5484d] hover:text-white"
          onClick={() => void appWindow?.close().catch(() => {})}
          aria-label="Close"
        >
          <Icon icon={["fas", "times"]} className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
