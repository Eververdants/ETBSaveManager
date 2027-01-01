import type { ReactNode } from "react";
import { Inbox, type LucideIcon } from "lucide-react";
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

export default EmptyState;
