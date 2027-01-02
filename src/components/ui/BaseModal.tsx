import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { RADIUS } from "@/styles/radius";
import { useModalPresence } from "@/hooks/useModalPresence";
import { cn } from "@/utils/ui/format";
import Icon from "./Icon";
import { useI18n } from "@/i18n/loader";

export interface BaseModalProps {
  visible: boolean;
  onClose?: () => void;
  title?: ReactNode;
  children: ReactNode;
  showClose?: boolean;
  dismissable?: boolean;
  maxWidth?: string;
  className?: string;
  overlayClassName?: string;
  footer?: ReactNode;
}

export function BaseModal({
  visible,
  onClose,
  title,
  children,
  showClose = true,
  dismissable = true,
  maxWidth = "560px",
  className,
  overlayClassName,
  footer,
}: BaseModalProps) {
  const { t } = useI18n();
  const { mounted, open, rootRef } = useModalPresence(visible);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissable) {
        e.stopPropagation();
        onClose?.();
      }
    };
    document.addEventListener("keydown", onKey, true);
    const timer = window.setTimeout(() => {
      if (!containerRef.current) return;
      const focusable = containerRef.current.querySelector<HTMLElement>(
        "input, textarea, select, button:not([disabled]), [tabindex]:not([tabindex='-1'])",
      );
      focusable?.focus({ preventScroll: true });
    }, 30);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      window.clearTimeout(timer);
    };
  }, [open, dismissable, onClose]);

  if (!mounted) return null;

  return createPortal(
    <div
      ref={rootRef}
      data-state={open ? "open" : "closed"}
      className={cn(
        "modal-overlay fixed inset-0 z-[300] flex items-center justify-center bg-overlay/45 p-6 backdrop-blur-xs",
        overlayClassName,
      )}
      onMouseDown={(e) => {
        if (open && e.target === e.currentTarget && dismissable) onClose?.();
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        className={cn("modal-sheet flex max-h-[88vh] w-full flex-col overflow-hidden text-fg", className)}
        style={{
          maxWidth,
          borderRadius: RADIUS.sheet,
          backgroundColor: "var(--bg-elevated)",
          border: "1px solid rgba(128, 122, 112, 0.22)",
          boxShadow: "0 24px 64px -16px rgba(0, 0, 0, 0.28), 0 4px 16px -4px rgba(0, 0, 0, 0.08)",
        }}
      >
        {(title || showClose) && (
          <div className="flex shrink-0 items-center justify-between gap-4 px-6 pt-6 pb-3">
            <h3 className="truncate text-base font-semibold text-fg">{title}</h3>
            {showClose && dismissable && (
              <button
                type="button"
                onClick={() => onClose?.()}
                aria-label={t("common.close")}
                className="flex h-8 w-8 items-center justify-center rounded-control bg-fg/[0.06] text-fg-secondary transition-[background-color,color] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.1] hover:text-fg"
              >
                <Icon icon={X} className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="shrink-0 border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export default BaseModal;
