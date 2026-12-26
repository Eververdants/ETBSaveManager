/**
 * UI types
 * Shared types for toasts, popups, notifications, menus, and animations.
 */

import type { LucideIcon } from "lucide-react";

/** Sidebar glyph names, mapped to Lucide icons by `SidebarGlyph`. */
export type SidebarGlyphName =
  "archives" | "create" | "mods" | "trash" | "about" | "settings" | "search" | "pin" | "sidebar" | "back" | "forward";

/** Sidebar menu item configuration */
export interface MenuConfig {
  id: number;
  textKey: string;
  glyph?: SidebarGlyphName;
  action: string;
  descriptionKey: string;
  /** Logical route key used to resolve the active menu item. */
  route: string;
  /** Actual router path opened by the item. */
  to: string;
  /** Render as the primary call-to-action. */
  accent?: boolean;
}

/** Toast notification options */
export interface ToastOptions {
  actions?: Array<{ text: string; onClick: (id: string) => void }>;
  position?: string;
  duration?: number;
  icon?: LucideIcon;
  type?: string;
}

/** Popup dialog options */
export interface PopupOptions {
  message: string;
  type?: string;
  icon?: LucideIcon;
  title?: string;
  direction?: string;
  duration?: number;
  maxWidth?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
  onClose?: () => void;
}

/** Notification popup options */
export interface NotificationOptions {
  message: string;
  type?: string;
  position?: string;
  duration?: number;
  icon?: LucideIcon;
  actions?: Array<{ text: string; onClick: (id: string) => void }>;
  onClose?: (id: string) => void;
}

/** Animation parameters for GSAP */
export interface AnimationParams {
  duration: number;
  ease: string;
  delay: number;
  force3D: boolean;
  stagger?: number;
}

/** Log entry for the logging service */
export interface LogEntry {
  id: number;
  type: "log" | "error" | "warn" | "info";
  message: string;
  timestamp: string;
  date: Date;
}

/** Undo action for the undo/redo composable */
export interface UndoAction {
  description: string;
  undo: () => Promise<void>;
  redo?: () => Promise<void>;
}

/** Translation function signature used by i18n helpers. */
export type TranslateFn = (key: string, ...args: unknown[]) => string;
