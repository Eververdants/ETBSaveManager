/**
 * Shared cross-layer types.
 *
 * Grouped by concern below: archive view data, UI primitives, app updates and
 * the resource scheduler. Domain-specific models live in `src/domain/`.
 */
import type { LucideIcon } from "lucide-react";

// ── Archive ────────────────────────────────────────────────────────────────

/** Main archive data structure used across the app */
export interface ArchiveData {
  id: number;
  name: string;
  /** Display name from MAINSAVE's SaveDisplayNamesLookup (what the game shows). */
  displayName?: string | null;
  currentLevel: string;
  gameMode: string;
  archiveDifficulty: string;
  actualDifficulty: string;
  isVisible: boolean;
  path: string;
  date: string;
}

// ── UI ─────────────────────────────────────────────────────────────────────

/** Sidebar glyph names, mapped to Lucide icons by `SidebarGlyph`. */
export type SidebarGlyphName =
  | "archives"
  | "create"
  | "mods"
  | "trash"
  | "about"
  | "settings"
  | "search"
  | "pin"
  | "sidebar"
  | "back"
  | "forward";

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

/** Undo action for the undo/redo store */
export interface UndoAction {
  description: string;
  undo: () => Promise<void>;
  redo?: () => Promise<void>;
}

// ── App updates ────────────────────────────────────────────────────────────

/** Information about an available update */
export interface UpdateInfo {
  version: string;
  date: string;
  body: string;
  prerelease: boolean;
  shouldUpdate: boolean;
  source: string;
}

/** Progress reported while downloading and installing an update */
export interface UpdateDownloadProgress {
  stage: "downloading" | "installing";
  downloadedBytes: number;
  contentLength: number | null;
}

/** Configuration for an update source */
export interface UpdateSourceConfig {
  name: string;
  releasesUrl: string;
}

// ── Resource scheduler ─────────────────────────────────────────────────────

/** Operation priority levels for resource scheduling */
export type OperationPriority = "critical" | "high" | "medium" | "low" | "idle";

/** Recognized operation types the scheduler can detect */
export type OperationType =
  | "loading-archives"
  | "batch-creating"
  | "searching"
  | "animating"
  | "navigating"
  | "rendering"
  | "editing"
  | "previewing"
  | "interacting"
  | "idle"
  | "background";

/** A detected operation context */
export interface OperationContext {
  type: OperationType;
  priority: OperationPriority;
  label: string;
  startedAt: number;
  /** Optional metadata for richer scheduling decisions */
  metadata?: {
    /** Estimated progress 0-100 */
    progress?: number;
    /** Total items being processed */
    totalItems?: number;
    /** Items completed */
    completedItems?: number;
  };
}

/** Resource allocation profile for an operation */
export interface ResourceProfile {
  /** Animation frame CPU budget factor (0-1). 1 = full budget */
  cpuBudget: number;
  /** Animation quality level */
  animationQuality: "high" | "medium" | "low" | "disabled";
  /** Whether to prioritize DOM/rendering updates */
  renderPriority: boolean;
  /** Memory management: aggressive vs conservative GC */
  gcStrategy: "aggressive" | "normal" | "conservative";
  /** Background task deferral: minimum idle ms before running bg tasks */
  backgroundTaskThreshold: number;
  /** Whether to throttle non-critical event handlers */
  throttleInput: boolean;
  /** Virtual scroll / list optimization level */
  virtualizationLevel: "full" | "reduced" | "minimal";
}

/** A deferrable background task */
export interface ScheduledTask {
  id: string;
  label: string;
  priority: OperationPriority;
  fn: () => Promise<void> | void;
  /** Max time in ms this task can run per cycle before yielding */
  timeBudget: number;
  /** Whether this task must eventually run even if always deferred */
  persistent: boolean;
}

/** Resource scheduler state snapshot */
export interface SchedulerState {
  currentOperation: OperationType;
  currentPriority: OperationPriority;
  resourceProfile: ResourceProfile;
  activeOperationsCount: number;
  /** Current FPS (from performance monitor) */
  currentFps: number;
  /** Current memory usage MB */
  currentMemoryMb: number;
  /** Whether the system is overloaded */
  isOverloaded: boolean;
  /** Number of pending background tasks */
  pendingTasks: number;
  /** Active prediction (null if none) */
  prediction: PredictionState;
}

/** A prediction about a future operation — enables proactive resource allocation */
export interface Prediction {
  /** The operation type expected to start */
  type: OperationType;
  /** Confidence level 0-1 (0.7+ = commit resources immediately) */
  confidence: number;
  /** Estimated ms until the operation starts (default 300) */
  leadTime: number;
  /** When the prediction was registered */
  createdAt: number;
  /** Human-readable label for what triggered this prediction */
  source: string;
}

/** Resource scheduler prediction snapshot */
export interface PredictionState {
  active: Prediction | null;
  phase: "idle" | "preparing" | "committed";
}
