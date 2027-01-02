import type { TrashedArchive } from "@/domain/archive/models";

export type TrashSortMode = "recent" | "name" | "size";
export type TrashGridDensity = "comfortable" | "compact";

export interface TrashFilterOptions {
  query: string;
  difficulty: string;
  sortBy: TrashSortMode;
  locale?: string;
}

export function normalizeTrashDifficulty(value: string): string {
  return value.trim().toLowerCase();
}

function baseName(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  return (normalized.slice(normalized.lastIndexOf("/") + 1) || normalized).toLowerCase();
}

/**
 * Filters locally without mutating the source list. `recent` preserves the
 * backend's mtime-descending order via each item's original index.
 */
export function filterTrashArchives(items: readonly TrashedArchive[], options: TrashFilterOptions): TrashedArchive[] {
  const query = options.query.trim().toLowerCase();
  const difficulty = normalizeTrashDifficulty(options.difficulty);

  return items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      if (difficulty && normalizeTrashDifficulty(item.difficulty) !== difficulty) return false;
      if (!query) return true;
      return item.name.toLowerCase().includes(query) || baseName(item.originalPath).includes(query);
    })
    .sort((a, b) => {
      if (options.sortBy === "name") {
        return a.item.name.localeCompare(b.item.name, options.locale) || a.index - b.index;
      }
      if (options.sortBy === "size") {
        return (
          b.item.fileSize - a.item.fileSize ||
          a.item.name.localeCompare(b.item.name, options.locale) ||
          a.index - b.index
        );
      }
      return a.index - b.index;
    })
    .map(({ item }) => item);
}

function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value.trim());
  if (match) {
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function compactTrashDate(
  value: string,
  locale: string,
  todayLabel: string,
  yesterdayLabel: string,
  now: Date = new Date(),
): string {
  const date = parseLocalDate(value);
  if (!date) return "";
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(date)) / 86_400_000);
  if (days === 0) return todayLabel;
  if (days === 1) return yesterdayLabel;
  const sameYear = now.getFullYear() === date.getFullYear();
  return date.toLocaleDateString(
    locale,
    sameYear ? { month: "short", day: "numeric" } : { year: "numeric", month: "numeric", day: "numeric" },
  );
}

export type TrashRestoreItemOutcome = "restored" | "conflict" | "failed";

export interface TrashRestoreBatchOutcome {
  succeeded: TrashedArchive[];
  conflicts: TrashedArchive[];
  /** Non-conflict failures; succeeded + conflicts + failed === input length. */
  failed: TrashedArchive[];
}

export interface TrashDeleteBatchOutcome {
  succeeded: TrashedArchive[];
  failed: TrashedArchive[];
}

export type TrashRestoreFn = (
  originalPath: string,
  overwrite: boolean,
) => Promise<{ success: boolean; errorType?: string }>;

export type TrashDeleteFn = (originalPath: string) => Promise<{ success: boolean }>;

/** Sequential runner: failures/conflicts stay distinct and never abort later items. */
export async function restoreTrashItems(
  targets: readonly TrashedArchive[],
  restoreFn: TrashRestoreFn,
  options: {
    overwrite?: boolean;
    onSettled?: (item: TrashedArchive, outcome: TrashRestoreItemOutcome, processed: number) => void;
  } = {},
): Promise<TrashRestoreBatchOutcome> {
  const overwrite = options.overwrite ?? false;
  const succeeded: TrashedArchive[] = [];
  const conflicts: TrashedArchive[] = [];
  const failed: TrashedArchive[] = [];
  let processed = 0;

  for (const item of targets) {
    let outcome: TrashRestoreItemOutcome;
    try {
      const result = await restoreFn(item.originalPath, overwrite);
      if (result.success) {
        succeeded.push(item);
        outcome = "restored";
      } else if (!overwrite && result.errorType === "duplicate_name") {
        conflicts.push(item);
        outcome = "conflict";
      } else {
        failed.push(item);
        outcome = "failed";
      }
    } catch {
      failed.push(item);
      outcome = "failed";
    }
    processed += 1;
    options.onSettled?.(item, outcome, processed);
  }

  return { succeeded, conflicts, failed };
}

export async function deleteTrashItems(
  targets: readonly TrashedArchive[],
  deleteFn: TrashDeleteFn,
  onSettled?: (item: TrashedArchive, deleted: boolean, processed: number) => void,
): Promise<TrashDeleteBatchOutcome> {
  const succeeded: TrashedArchive[] = [];
  const failed: TrashedArchive[] = [];
  let processed = 0;

  for (const item of targets) {
    let deleted: boolean;
    try {
      deleted = (await deleteFn(item.originalPath)).success;
    } catch {
      deleted = false;
    }
    (deleted ? succeeded : failed).push(item);
    processed += 1;
    onSettled?.(item, deleted, processed);
  }

  return { succeeded, failed };
}
