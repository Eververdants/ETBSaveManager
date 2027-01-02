/**
 * Domain Models - Archive
 * Core business entities for archive management
 */

export interface Archive {
  id: number;
  name: string;
  /** Display name from MAINSAVE's SaveDisplayNamesLookup (what the game shows). */
  displayName?: string | null;
  difficulty: string;
  actualDifficulty: string;
  mode: string;
  date: string;
  currentLevel: string;
  hidden: boolean;
  path: string;
  isVisible?: boolean;
}

export interface ArchiveMetadata {
  id: number;
  name: string;
  /** Display name from MAINSAVE's SaveDisplayNamesLookup (what the game shows). */
  displayName?: string | null;
  difficulty: string;
  mode: string;
  date: string;
  hidden: boolean;
  path: string;
  isVisible?: boolean;
  fileSize: number;
}

export interface ArchiveDetail {
  path: string;
  currentLevel: string;
  actualDifficulty: string;
}

/**
 * One soft-deleted archive sitting in the recycle bin.
 * `path` points at the `.sav.trash` file on disk (diagnostics); every
 * backend call (restore / permanent delete) is addressed by `originalPath`,
 * the `.sav` location the archive would return to — the backend recomputes
 * the trash location from it.
 */
export interface TrashedArchive {
  id: number;
  name: string;
  difficulty: string;
  mode: string;
  date: string;
  path: string;
  originalPath: string;
  fileSize: number;
}

/** Outcome of a restore attempt the trash page can branch on. */
export type RestoreTrashOutcome =
  { status: "success" } | { status: "conflict"; archiveName: string } | { status: "error"; message: string };

/** Typed failure reason a caller can branch on (backend overwrite guard). */
export type ArchiveErrorType = "duplicate_name";

export interface ArchiveServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  errorType?: ArchiveErrorType;
}

export interface CreateArchivePlayer {
  steamId: string;
  /** Item names as stored in the save; written back verbatim by the backend. */
  inventory: string[];
  sanity: number;
}

export interface CreateArchiveOptions {
  archiveName: string;
  level: string;
  gameMode: string;
  difficulty: string;
  actualDifficulty: string;
  players: CreateArchivePlayer[];
  basicArchive: Record<string, unknown>;
  mainEnding: boolean;
  megUnlocked: boolean;
}

/**
 * Result of the backend's pre-flight archive-name availability check
 * (`check_archive_name`). When `available` is false, `suggestion` holds a
 * first-free alternative like "Hotel (2)" (empty when none could be found).
 */
export interface ArchiveNameAvailability {
  available: boolean;
  suggestion: string;
}
