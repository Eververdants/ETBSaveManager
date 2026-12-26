import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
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
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissable) {
        e.stopPropagation();
        onClose?.();
      }
    };
    document.addEventListener("keydown", onKey, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = setTimeout(() => {
      if (!containerRef.current) return;
      const focusable = containerRef.current.querySelector<HTMLElement>(
        "input, textarea, select, button:not([disabled]), [tabindex]:not([tabindex='-1'])",
      );
      focusable?.focus();
    }, 30);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prevOverflow;
      clearTimeout(timer);
    };
  }, [visible, dismissable, onClose]);

  if (!visible) return null;

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 z-[300] flex items-center justify-center bg-overlay p-6 backdrop-blur-xl animate-[fadeIn_0.2s_ease]",
        overlayClassName,
      )}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && dismissable) onClose?.();
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        className={cn(
          "max-h-[88vh] w-full overflow-hidden rounded-sheet border border-line bg-surface text-fg shadow-glass flex flex-col",
          className,
        )}
        style={{ maxWidth }}
      >
        {(title || showClose) && (
          <div className="flex shrink-0 items-center justify-between gap-4 px-7 pt-6 pb-3">
            <h3 className="truncate text-lg font-semibold text-fg">{title}</h3>
            {showClose && (
              <button
                type="button"
                onClick={() => onClose?.()}
                aria-label={t("common.close")}
                className="flex h-8 w-8 items-center justify-center rounded-pill border border-line bg-surface-2/60 text-fg-secondary transition hover:bg-surface-hover hover:text-fg"
              >
                <Icon icon={X} className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-7 py-4">{children}</div>
        {footer && <div className="shrink-0 border-t border-line px-7 py-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export default BaseModal;
