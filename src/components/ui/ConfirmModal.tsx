import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Info, LoaderCircle, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { RADIUS } from "@/styles/radius";
import { useModalPresence } from "@/hooks/useModalPresence";
import { cn } from "@/utils/ui/format";
import Icon from "./Icon";

export interface ConfirmPreview {
  title: string;
  subtitle?: string;
  image?: string;
}

export interface ConfirmModalProps {
  show: boolean;
  title: string;
  message?: string;
  description?: string;
  preview?: ConfirmPreview | null;
  type?: "danger" | "warning" | "info" | "success";
  confirmText?: string;
  cancelText?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const TONE: Record<NonNullable<ConfirmModalProps["type"]>, string> = {
  danger: "bg-danger-soft text-danger",
  warning: "bg-warn-soft text-warn",
  success: "bg-ok-soft text-ok",
  info: "bg-info-soft text-info",
};

const TYPE_ICON: Record<NonNullable<ConfirmModalProps["type"]>, LucideIcon> = {
  danger: Trash2,
  warning: TriangleAlert,
  success: Check,
  info: Info,
};

const FOCUSABLE = "button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex='-1'])";

interface DialogContent {
  title: string;
  message?: string;
  description?: string;
  preview?: ConfirmPreview | null;
  type: NonNullable<ConfirmModalProps["type"]>;
  confirmText?: string;
  cancelText?: string;
}

/**
 * Compact confirmation sheet. Three structural radius tiers only:
 * sheet (24 dialog) → surface (16 preview well, 8+8 concentric with thumb) →
 * control (8 icon badge, thumbnail, buttons). Spacing is on the 4px grid.
 */
export function ConfirmModal({
  show,
  title,
  message,
  description,
  preview,
  type = "warning",
  confirmText,
  cancelText,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const { mounted, open, rootRef } = useModalPresence(show);
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descId = useId();

  const [content, setContent] = useState<DialogContent>({
    title,
    message,
    description,
    preview,
    type,
    confirmText,
    cancelText,
  });
  const previewChanged =
    Boolean(content.preview) !== Boolean(preview) ||
    (content.preview !== null &&
      content.preview !== undefined &&
      preview !== null &&
      preview !== undefined &&
      (content.preview.title !== preview.title ||
        content.preview.subtitle !== preview.subtitle ||
        content.preview.image !== preview.image));

  // Sync during render only while open (React's derived-state pattern). Once
  // closing starts, retain the last opened snapshot until unmount so callers
  // clearing their target state cannot collapse the sheet mid-exit.
  if (
    show &&
    (content.title !== title ||
      content.message !== message ||
      content.description !== description ||
      previewChanged ||
      content.type !== type ||
      content.confirmText !== confirmText ||
      content.cancelText !== cancelText)
  ) {
    setContent({ title, message, description, preview, type, confirmText, cancelText });
  }

  const shownTitle = show ? title : content.title;
  const shownMessage = show ? message : content.message;
  const shownDescription = show ? description : content.description;
  const shownPreview = show ? preview : content.preview;
  const shownType = show ? type : content.type;
  const shownConfirmText = show ? confirmText : content.confirmText;
  const shownCancelText = show ? cancelText : content.cancelText;

  const hasMessage = !shownPreview && Boolean(shownMessage);
  const hasBodyText = hasMessage || Boolean(shownDescription);

  // Focus Cancel by default (Enter cannot accidentally confirm a destructive
  // action), trap Tab inside the sheet, and restore trigger focus on close.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelRef.current?.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (!loading) onCancel();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, loading, onCancel]);

  if (!mounted) return null;

  const glyph = TYPE_ICON[shownType];

  return createPortal(
    <div
      ref={rootRef}
      data-state={open ? "open" : "closed"}
      className="modal-overlay fixed inset-0 z-[400] flex items-center justify-center bg-overlay/45 p-6 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (open && e.target === e.currentTarget && !loading) onCancel();
      }}
    >
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={hasBodyText ? descId : undefined}
        className="modal-sheet w-full max-w-sm text-fg outline-none"
        style={{
          borderRadius: RADIUS.sheet,
          backgroundColor: "var(--bg-elevated)",
          border: "1px solid rgba(128, 122, 112, 0.22)",
          boxShadow: "0 24px 64px -16px rgba(0, 0, 0, 0.28), 0 4px 16px -4px rgba(0, 0, 0, 0.08)",
          padding: 24,
        }}
      >
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-control text-base",
              TONE[shownType],
            )}
          >
            <Icon icon={glyph} className="h-5 w-5" strokeWidth={1.9} />
          </span>
          <h3 id={titleId} className="min-w-0 break-words text-base leading-6 font-semibold text-fg">
            {shownTitle}
          </h3>
        </div>

        {shownPreview && (
          <div className="mt-4 flex items-center gap-3 rounded-surface bg-fg/[0.045] p-2">
            {shownPreview.image && (
              <img src={shownPreview.image} alt="" className="h-10 w-16 shrink-0 rounded-control object-cover" />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="truncate text-[13px] leading-5 font-medium text-fg">{shownPreview.title}</p>
              {shownPreview.subtitle && (
                <p className="truncate text-xs leading-4 text-fg-secondary">{shownPreview.subtitle}</p>
              )}
            </div>
          </div>
        )}

        {hasBodyText && (
          <div id={descId} className="mt-4 flex flex-col gap-1">
            {hasMessage && <p className="break-words text-[13px] leading-5 text-fg-secondary">{shownMessage}</p>}
            {shownDescription && <p className="break-words text-xs leading-5 text-fg-tertiary">{shownDescription}</p>}
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="inline-flex h-8 min-w-16 items-center justify-center rounded-control bg-fg/[0.06] px-3 text-xs font-medium text-fg transition-[background-color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-fg/[0.1] active:scale-[0.98] disabled:opacity-40"
          >
            {shownCancelText}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={cn(
              "inline-flex h-8 min-w-16 items-center justify-center gap-2 rounded-control px-3 text-xs font-medium text-white transition-[filter,background-color,scale] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] disabled:opacity-40",
              shownType === "danger" ? "bg-danger hover:bg-danger-hover" : "bg-primary hover:bg-primary-hover",
            )}
          >
            {loading && <Icon icon={LoaderCircle} className="h-3.5 w-3.5" spin />}
            {shownConfirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default ConfirmModal;
