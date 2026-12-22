import { useEffect } from "react";
import { createPortal } from "react-dom";
import { usePopupStore } from "@/services/popupService";
import { useI18n } from "@/i18n/loader";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";

export default function PromptPopup() {
  const popup = usePopupStore((s) => s.current);
  const close = usePopupStore((s) => s.close);
  const { t } = useI18n();

  useEffect(() => {
    if (!popup?.duration) return;
    const timer = setTimeout(() => close(), popup.duration);
    return () => clearTimeout(timer);
  }, [popup, close]);

  if (!popup) return null;

  const type = popup.type ?? "info";
  const tone = {
    success: "bg-ok-soft text-ok",
    error: "bg-danger-soft text-danger",
    warning: "bg-warn-soft text-warn",
    info: "bg-info-soft text-info",
  }[type as "success" | "error" | "warning" | "info"];

  const icon =
    popup.icon ??
    (type === "success"
      ? ["fas", "check-circle"]
      : type === "error"
        ? ["fas", "times-circle"]
        : type === "warning"
          ? ["fas", "exclamation-triangle"]
          : ["fas", "info-circle"]);

  const handleCancel = () => {
    popup.onCancel?.();
    close();
  };

  const handleConfirm = () => {
    popup.onConfirm?.();
    close();
  };

  const hasActions = Boolean(popup.onConfirm || popup.onCancel || popup.confirmText || popup.cancelText);

  return createPortal(
    <div
      className="fixed inset-0 z-[450] flex items-center justify-center bg-overlay p-6 backdrop-blur-xl animate-[fadeIn_0.2s_ease]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm rounded-modal border border-line bg-surface p-7 text-center text-fg shadow-glass animate-[popIn_0.22s_ease]"
        style={popup.maxWidth ? { maxWidth: popup.maxWidth } : undefined}
      >
        <div className={cn("mx-auto flex h-14 w-14 items-center justify-center rounded-pill text-2xl", tone)}>
          <Icon icon={icon} />
        </div>
        {popup.title && <h3 className="mt-4 text-lg font-semibold">{popup.title}</h3>}
        <p className="mt-3 whitespace-pre-line text-sm leading-6 text-fg-secondary">{popup.message}</p>
        <div className="mt-6 flex justify-center gap-3">
          {hasActions ? (
            <>
              {popup.onCancel !== undefined || popup.cancelText ? (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="rounded-pill border border-line bg-surface-2 px-5 py-2 text-sm text-fg transition hover:bg-surface-hover"
                >
                  {popup.cancelText ?? t("common.cancel")}
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleConfirm}
                className="rounded-pill bg-primary px-5 py-2 text-sm font-medium text-white shadow-card transition hover:bg-primary-hover"
              >
                {popup.confirmText ?? t("common.confirm")}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => close()}
              className="rounded-pill bg-primary px-6 py-2 text-sm font-medium text-white shadow-card transition hover:bg-primary-hover"
            >
              {t("common.confirm")}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
