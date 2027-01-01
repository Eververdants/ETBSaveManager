/**
 * Pure creation-domain model for the unified archive studio.
 * No React or Tauri imports — safe to unit test and reuse on both modes.
 */
import { ENDING_LEVELS, ENDINGS_CONFIG } from "@/data/endingsData";
import { formatDifficulty, isMEGUnlocked, isSideStoryline } from "@/utils/archiveCreationUtils";
import type { CreateArchiveOptions } from "./models";

export const DIFFICULTY_VALUES = ["easy", "normal", "hard", "nightmare"] as const;
export type DifficultyValue = (typeof DIFFICULTY_VALUES)[number];

export const INVENTORY_SLOT_COUNT = 12;
export const ARCHIVE_NAME_MAX_LENGTH = 64;
export const COPIES_MIN = 1;
export const COPIES_MAX = 99;

/** Mirrors the filename character whitelist in src-tauri/src/new_save.rs minus `_`. */
const NAME_CHARS_RE = /^[\p{L}\p{N} \-()]+$/u;
const OFFLINE_STEAM_RE = /^(\d{5})-\d{15}$/;

export interface PlayerDraft {
  /** Local React key — distinct from steamId even if drafts are rebuilt. */
  id: string;
  /** Normalised Steam ID (online 17-digit or offline 5-digit account prefix). */
  steamId: string;
  isOfflinePlayer: boolean;
  username: string | null;
  sanity: number;
  inventory: Array<string | null>;
  /** Persisted save key (e.g. EOS-suffixed) carried through the edit page. */
  originalSteamId?: string;
}

export interface SingleDraft {
  levelKey: string | null;
  name: string;
  /** Once true, changing level no longer overwrites the user's typed name. */
  nameTouched: boolean;
  difficulty: DifficultyValue;
  players: PlayerDraft[];
}

export interface BatchDraft {
  /** Insertion-ordered selected level keys. */
  selectedLevels: string[];
  difficulty: DifficultyValue;
  copies: number;
  namePrefix: string;
}

export type PlayerDraftError = "required" | "format" | "duplicate";

export interface SteamIdValidation {
  valid: boolean;
  steamId: string;
  isOfflinePlayer: boolean;
  error?: PlayerDraftError;
}

export type ArchiveNameError = "empty" | "underscore" | "chars" | "tooLong";

export interface ArchiveNameValidation {
  valid: boolean;
  trimmed: string;
  error?: ArchiveNameError;
}

export interface BatchTarget {
  name: string;
  level: string;
}

export type GalleryRouteFilter = number | "all";

/** Ordered unique union across all routes (main route first, then branch exclusives). */
export const ALL_GALLERY_LEVELS: string[] = Array.from(new Set(Object.values(ENDING_LEVELS).flat()));

export function isDifficultyValue(value: string): value is DifficultyValue {
  return (DIFFICULTY_VALUES as readonly string[]).includes(value);
}

export function createEmptyInventory(): Array<string | null> {
  return Array<string | null>(INVENTORY_SLOT_COUNT).fill(null);
}

export function createEmptySingleDraft(): SingleDraft {
  return { levelKey: null, name: "", nameTouched: false, difficulty: "normal", players: [] };
}

export function createEmptyBatchDraft(): BatchDraft {
  return { selectedLevels: [], difficulty: "normal", copies: 1, namePrefix: "" };
}

export function validateSteamId(raw: string): SteamIdValidation {
  const steamId = raw.trim();
  if (!steamId) return { valid: false, steamId: "", isOfflinePlayer: false, error: "required" };
  if (steamId.includes("-")) {
    const offline = OFFLINE_STEAM_RE.exec(steamId);
    if (offline) return { valid: true, steamId: offline[1], isOfflinePlayer: true };
    return { valid: false, steamId: "", isOfflinePlayer: false, error: "format" };
  }
  if (!/^\d+$/.test(steamId) || steamId.length !== 17) {
    return { valid: false, steamId: "", isOfflinePlayer: false, error: "format" };
  }
  return { valid: true, steamId, isOfflinePlayer: false };
}

export type AddPlayerResult =
  { ok: true; players: PlayerDraft[]; added: PlayerDraft } | { ok: false; error: PlayerDraftError };

export function addPlayerDraft(
  players: readonly PlayerDraft[],
  rawSteamId: string,
  localId: string,
  localSuffix = "(本地)",
): AddPlayerResult {
  const validation = validateSteamId(rawSteamId);
  if (!validation.valid) return { ok: false, error: validation.error ?? "format" };
  if (players.some((p) => p.steamId === validation.steamId)) {
    return { ok: false, error: "duplicate" };
  }
  const added: PlayerDraft = {
    id: localId,
    steamId: validation.steamId,
    isOfflinePlayer: validation.isOfflinePlayer,
    username: validation.isOfflinePlayer ? `${validation.steamId}${localSuffix}` : null,
    sanity: 100,
    inventory: createEmptyInventory(),
  };
  return { ok: true, players: [...players, added], added };
}

export function removePlayerDraft(players: readonly PlayerDraft[], id: string): PlayerDraft[] {
  return players.filter((p) => p.id !== id);
}

export function updatePlayerInventory(
  players: readonly PlayerDraft[],
  id: string,
  slot: number,
  item: string | null,
): PlayerDraft[] {
  if (!Number.isInteger(slot) || slot < 0 || slot >= INVENTORY_SLOT_COUNT) return [...players];
  return players.map((p) => {
    if (p.id !== id) return p;
    const inventory = p.inventory.slice(0, INVENTORY_SLOT_COUNT);
    while (inventory.length < INVENTORY_SLOT_COUNT) inventory.push(null);
    inventory[slot] = item;
    return { ...p, inventory };
  });
}

export function clearPlayerInventory(players: readonly PlayerDraft[], id: string): PlayerDraft[] {
  return players.map((p) => (p.id === id ? { ...p, inventory: createEmptyInventory() } : p));
}

export function updatePlayerSanity(players: readonly PlayerDraft[], id: string, sanity: number): PlayerDraft[] {
  const clamped = Math.max(0, Math.min(100, Math.round(sanity)));
  return players.map((p) => (p.id === id ? { ...p, sanity: clamped } : p));
}

export function validateArchiveNameInput(raw: string): ArchiveNameValidation {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, trimmed, error: "empty" };
  if (trimmed.length > ARCHIVE_NAME_MAX_LENGTH) return { valid: false, trimmed, error: "tooLong" };
  if (trimmed.includes("_")) return { valid: false, trimmed, error: "underscore" };
  if (!NAME_CHARS_RE.test(trimmed)) return { valid: false, trimmed, error: "chars" };
  return { valid: true, trimmed };
}

/** Derives a clean, editable default archive name from a localised level label. */
export function suggestArchiveName(label: string, fallback = "Archive"): string {
  const cleaned = label
    .replace(/[_.]/g, " ")
    .replace(/[^\p{L}\p{N} \-()]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, ARCHIVE_NAME_MAX_LENGTH) || fallback;
}

export function isSingleDraftReady(draft: SingleDraft): boolean {
  return Boolean(draft.levelKey) && validateArchiveNameInput(draft.name).valid;
}

/** Builds the backend payload for a single archive. */
export function buildSingleCreateOptions(
  draft: SingleDraft,
  basicArchive: Record<string, unknown>,
): CreateArchiveOptions {
  const level = draft.levelKey;
  if (!level) throw new Error("Level is required");
  const nameValidation = validateArchiveNameInput(draft.name);
  if (!nameValidation.valid) throw new Error(`Invalid archive name: ${nameValidation.error}`);
  const difficulty = formatDifficulty(draft.difficulty);
  const isSide = isSideStoryline(level);
  return {
    archiveName: nameValidation.trimmed,
    level,
    gameMode: "multiplayer",
    difficulty,
    actualDifficulty: difficulty,
    // Backend resolves EOS-suffixed PlayerData keys itself (new_save.rs).
    // Keep all 12 slots (empty slot = "None") so hand/off-hand positions survive.
    players: draft.players.map((p) => {
      const inventory = p.inventory
        .slice(0, INVENTORY_SLOT_COUNT)
        .map((item) => (item ? item : "None"));
      while (inventory.length < INVENTORY_SLOT_COUNT) inventory.push("None");
      return {
        steamId: p.steamId,
        inventory,
        sanity: Math.max(0, Math.min(100, p.sanity)),
      };
    }),
    basicArchive,
    mainEnding: isSide,
    megUnlocked: isMEGUnlocked(level) || isSide,
  };
}

export function clampCopies(copies: number): number {
  if (!Number.isFinite(copies)) return COPIES_MIN;
  return Math.max(COPIES_MIN, Math.min(COPIES_MAX, Math.round(copies)));
}

export function toggleLevelSelection(selected: readonly string[], level: string): string[] {
  return selected.includes(level) ? selected.filter((key) => key !== level) : [...selected, level];
}

/** Adds every currently visible level without dropping hidden selections. */
export function selectVisibleLevels(selected: readonly string[], visible: readonly string[]): string[] {
  const next = new Set(selected);
  for (const level of visible) next.add(level);
  return Array.from(next);
}

/** Removes only the visible levels so filtered batch editing never nukes other picks. */
export function deselectVisibleLevels(selected: readonly string[], visible: readonly string[]): string[] {
  const remove = new Set(visible);
  return selected.filter((level) => !remove.has(level));
}

export function buildBatchTargets(
  selectedLevels: readonly string[],
  copiesInput: number,
  namePrefixInput: string,
): BatchTarget[] {
  const copies = clampCopies(copiesInput);
  const prefix = namePrefixInput.trim().slice(0, 40);
  const targets: BatchTarget[] = [];
  if (prefix) {
    const total = selectedLevels.length * copies;
    let seq = 0;
    for (const level of selectedLevels) {
      for (let i = 0; i < copies; i++) {
        seq += 1;
        targets.push({ name: total === 1 ? prefix : `${prefix} (${seq})`, level });
      }
    }
    return targets;
  }
  for (const level of selectedLevels) {
    const baseName = suggestArchiveName(level).slice(0, ARCHIVE_NAME_MAX_LENGTH - 4);
    for (let i = 1; i <= copies; i++) {
      targets.push({ name: copies > 1 ? `${baseName}(${i})` : baseName, level });
    }
  }
  return targets;
}

export function buildBatchCreateOptions(
  target: BatchTarget,
  difficultyValue: DifficultyValue,
  basicArchive: Record<string, unknown>,
): CreateArchiveOptions {
  const difficulty = formatDifficulty(difficultyValue);
  const isSide = isSideStoryline(target.level);
  return {
    archiveName: target.name,
    level: target.level,
    gameMode: "multiplayer",
    difficulty,
    actualDifficulty: difficulty,
    players: [],
    basicArchive,
    mainEnding: isSide,
    megUnlocked: isMEGUnlocked(target.level) || isSide,
  };
}

export interface GalleryFilterInput {
  route: GalleryRouteFilter;
  query: string;
  labelOf: (levelKey: string) => string;
}

/** Filters by route and matches against localised name, raw key or level number. */
export function filterGalleryLevels({ route, query, labelOf }: GalleryFilterInput): string[] {
  const q = query.trim().toLowerCase();
  const pool = route === "all" ? ALL_GALLERY_LEVELS : (ENDING_LEVELS[route] ?? ALL_GALLERY_LEVELS);
  if (!q) return [...pool];
  return pool.filter((key) => {
    if (key.toLowerCase().includes(q)) return true;
    const label = labelOf(key).toLowerCase();
    if (label.includes(q)) return true;
    // Also allow compact numeric queries like "0" or "5.1" to match "Level 5.1 …"
    const numeric = q.replace(/^level\s*/, "");
    return /^\d+(?:\.\d+)?$/.test(numeric) && new RegExp(`level\\s*${numeric.replace(".", "\\.")}(?!\\d)`).test(label);
  });
}

export function levelRouteIds(levelKey: string): number[] {
  return ENDINGS_CONFIG.filter((cfg) => (ENDING_LEVELS[cfg.id] ?? []).includes(levelKey)).map((cfg) => cfg.id);
}

/** 1-based progression index on the main route, or null for branch-only levels. */
export function mainRouteIndex(levelKey: string): number | null {
  const idx = ENDING_LEVELS[0].indexOf(levelKey);
  return idx >= 0 ? idx + 1 : null;
}
