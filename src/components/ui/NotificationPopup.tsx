import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useNotificationStore, type ToastItem } from "@/services/notificationService";
import { useI18n } from "@/i18n/loader";
import { useAppStore } from "@/stores/appStore";
import { TITLEBAR_HEIGHT } from "@/components/layout/chromeLayout";
import { cn } from "@/lib/utils";
import Icon from "./Icon";

function ToastCard({ item }: { item: ToastItem }) {
  const remove = useNotificationStore((s) => s.remove);
  const { t } = useI18n();
  const duration = item.duration ?? 3500;

  useEffect(() => {
    if (duration <= 0) return;
    const timer = setTimeout(() => {
      remove(item.id);
      item.onClose?.(item.id);
    }, duration);
    return () => clearTimeout(timer);
  }, [item, duration, remove]);

  const tone = {
    success: "text-ok bg-ok-soft",
    error: "text-danger bg-danger-soft",
    warning: "text-warn bg-warn-soft",
    info: "text-info bg-info-soft",
  }[(item.type as "success" | "error" | "warning" | "info") || "info"];

  const icon =
    item.icon ??
    (item.type === "success"
      ? ["fas", "check-circle"]
      : item.type === "error"
        ? ["fas", "times-circle"]
        : item.type === "warning"
          ? ["fas", "exclamation-triangle"]
          : ["fas", "info-circle"]);

  return (
    <div
      className="pointer-events-auto flex w-[340px] items-start gap-3 rounded-sheet border border-line bg-glass px-4 py-3 text-fg shadow-glass backdrop-blur-2xl animate-[slideInRight_0.25s_ease]"
      role="status"
    >
      <div className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-pill", tone)}>
        <Icon icon={icon} className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm leading-5">{item.message}</p>
        {item.actions && item.actions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {item.actions.map((action, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  action.onClick(item.id);
                  remove(item.id);
                }}
                className="rounded-pill bg-surface-2 px-3 py-1 text-xs font-medium text-fg transition hover:bg-surface-hover"
              >
                {action.text}
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={() => {
          remove(item.id);
          item.onClose?.(item.id);
        }}
        aria-label={t("common.close")}
        className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-pill text-fg-tertiary transition hover:bg-surface-hover hover:text-fg"
      >
        <Icon icon={["fas", "times"]} className="h-3 w-3" />
      </button>
    </div>
  );
}

export default function NotificationPopup() {
  const items = useNotificationStore((s) => s.items);
  const titleBarVisible = useAppStore((s) => s.titleBarVisible);
  if (items.length === 0) return null;
  return createPortal(
    <div
      className="pointer-events-none fixed right-5 z-[500] flex flex-col gap-2.5 transition-[top] duration-200"
      style={{ top: titleBarVisible ? TITLEBAR_HEIGHT + 12 : 12 }}
    >
      {items.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </div>,
    document.body,
  );
}
