import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Info, Inbox, LoaderCircle, Trash2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import Icon from "./Icon";

export interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  hint?: string;
  actionText?: string;
  actionIcon?: LucideIcon;
  onAction?: () => void;
  variant?: string;
  children?: ReactNode;
}

export function EmptyState({
  icon = Inbox,
  title,
  description,
  hint,
  actionText,
  actionIcon,
  onAction,
  children,
}: EmptyStateProps) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center justify-center gap-3 rounded-surface border border-line bg-surface/70 px-8 py-12 text-center shadow-card">
      <div className="flex h-14 w-14 items-center justify-center rounded-group bg-surface-2 text-2xl text-fg-secondary">
        <Icon icon={icon} />
      </div>
      <h3 className="text-lg font-semibold text-fg">{title}</h3>
      {description && <p className="text-sm text-fg-secondary">{description}</p>}
      {hint && <p className="text-xs text-fg-tertiary">{hint}</p>}
      {actionText && (
        <button
          type="button"
          onClick={onAction}
          className="mt-2 inline-flex items-center gap-2 rounded-pill bg-primary px-5 py-2.5 text-sm font-medium text-white shadow-card transition hover:bg-primary-hover"
        >
          {actionIcon && <Icon icon={actionIcon} />}
          {actionText}
        </button>
      )}
      {children}
    </div>
  );
}

export interface ConfirmModalProps {
  show: boolean;
  title: string;
  message: string;
  description?: string;
  type?: "danger" | "warning" | "info" | "success";
  confirmText?: string;
  cancelText?: string;
  loading?: boolean;
  archiveDetails?: { name?: string; currentLevel?: string; date?: string; archiveDifficulty?: string } | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  show,
  title,
  message,
  description,
  type = "warning",
  confirmText,
  cancelText,
  loading = false,
  archiveDetails,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [show, loading, onCancel]);

  if (!show) return null;

  const tone = {
    danger: "bg-danger-soft text-danger",
    warning: "bg-warn-soft text-warn",
    success: "bg-ok-soft text-ok",
    info: "bg-info-soft text-info",
  }[type];

  return createPortal(
    <div
      className="fixed inset-0 z-[400] flex items-center justify-center bg-overlay p-6 backdrop-blur-xl"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        className="w-full max-w-md rounded-sheet border border-line bg-surface p-7 text-fg shadow-glass"
      >
        <div className="flex items-start gap-4">
          <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-group text-lg", tone)}>
            <Icon icon={type === "danger" ? Trash2 : type === "success" ? Check : Info} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-semibold">{title}</h3>
            <p className="mt-1 break-words text-sm text-fg-secondary">{message}</p>
            {description && <p className="mt-1 text-xs text-fg-tertiary">{description}</p>}
            {archiveDetails && (
              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-group bg-surface-2/60 px-4 py-3 text-xs">
                {archiveDetails.name && (
                  <>
                    <dt className="text-fg-tertiary">Name</dt>
                    <dd className="truncate text-fg">{archiveDetails.name}</dd>
                  </>
                )}
                {archiveDetails.currentLevel && (
                  <>
                    <dt className="text-fg-tertiary">Level</dt>
                    <dd className="truncate text-fg">{archiveDetails.currentLevel}</dd>
                  </>
                )}
              </dl>
            )}
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="rounded-pill border border-line bg-surface-2/60 px-5 py-2 text-sm text-fg transition hover:bg-surface-hover disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={cn(
              "inline-flex items-center gap-2 rounded-pill px-5 py-2 text-sm font-medium text-white shadow-card transition disabled:opacity-60",
              type === "danger" ? "bg-danger hover:brightness-95" : "bg-primary hover:bg-primary-hover",
            )}
          >
            {loading && <Icon icon={LoaderCircle} spin />}
            {confirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default EmptyState;
