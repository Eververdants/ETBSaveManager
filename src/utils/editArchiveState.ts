import { ENDING_LEVELS } from "@/data/endingsData";
import { stripSteamIdSuffix } from "@/utils/steamIdUtils";

export const DIFFICULTY_KEYS = ["easy", "normal", "hard", "nightmare"] as const;
export type DifficultyKey = (typeof DIFFICULTY_KEYS)[number];

export interface EditablePlayer {
  /** Stable local draft id (kept across the board -> edit page round trip). */
  id?: string;
  steamId: string;
  originalSteamId?: string;
  inventory: Array<string | null>;
  sanity: number;
  username: string | null;
  isOfflinePlayer: boolean;
}

export interface EditDraftFields {
  name: string;
  currentLevel: string;
  difficulty: string;
  players: EditablePlayer[];
}

export type SteamIdValidation =
  | { valid: true; processedSteamId: string; isOfflinePlayer: boolean }
  | { valid: false; reason: "required" | "format" | "length" };

export function normalizeDifficulty(value: string | null | undefined): DifficultyKey {
  const candidate = (value ?? "").trim().toLowerCase();
  return (DIFFICULTY_KEYS as readonly string[]).includes(candidate) ? (candidate as DifficultyKey) : "normal";
}

export function clampSanity(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function normalizeInventory(inventory: readonly (string | null)[] | null | undefined): Array<string | null> {
  const slots = (inventory ?? []).map((item) => (item && item !== "None" ? item : null)).slice(0, 12);
  while (slots.length < 12) slots.push(null);
  return slots;
}

export function validateSteamIdInput(raw: string): SteamIdValidation {
  const value = raw.trim();
  if (!value) return { valid: false, reason: "required" };
  if (value.includes("-")) {
    if (/^\d{5}-\d{15}$/.test(value)) {
      return { valid: true, processedSteamId: value.split("-")[0], isOfflinePlayer: true };
    }
    return { valid: false, reason: "format" };
  }
  if (!/^\d+$/.test(value)) return { valid: false, reason: "format" };
  if (value.length !== 17) return { valid: false, reason: "length" };
  return { valid: true, processedSteamId: value, isOfflinePlayer: false };
}

/** Canonical string used to compare the live form against its loaded baseline. */
export function createDraftSnapshot(draft: EditDraftFields): string {
  return JSON.stringify({
    name: draft.name,
    currentLevel: draft.currentLevel,
    difficulty: normalizeDifficulty(draft.difficulty),
    players: draft.players.map((player) => ({
      steamId: player.steamId,
      originalSteamId: player.originalSteamId ?? null,
      sanity: clampSanity(player.sanity),
      isOfflinePlayer: player.isOfflinePlayer,
      username: player.username ?? null,
      inventory: normalizeInventory(player.inventory),
    })),
  });
}

/** Active index after deleting one row, keeping the same logical selection where possible. */
export function nextActivePlayerIndex(currentIndex: number, removedIndex: number, nextLength: number): number {
  if (nextLength <= 0) return 0;
  if (removedIndex < currentIndex) return Math.max(0, currentIndex - 1);
  return Math.max(0, Math.min(currentIndex, nextLength - 1));
}

/** Builds the exact Rust save payload maps, retaining persistent UE `_+_|` keys. */
export function buildPlayerSaveMaps(players: readonly EditablePlayer[]): {
  playerInventory: Record<string, Array<{ item: { name: string } }>>;
  playerSanity: Record<string, number>;
} {
  const playerInventory: Record<string, Array<{ item: { name: string } }>> = {};
  const playerSanity: Record<string, number> = {};
  for (const player of players) {
    const originalBase = player.originalSteamId
      ? stripSteamIdSuffix(player.originalSteamId).split("-")[0]
      : "";
    const steamId =
      player.originalSteamId && originalBase === player.steamId.trim()
        ? player.originalSteamId
        : player.steamId.trim();
    playerInventory[steamId] = normalizeInventory(player.inventory).map((item) => ({ item: { name: item || "None" } }));
    playerSanity[steamId] = clampSanity(player.sanity);
  }
  return { playerInventory, playerSanity };
}

/** Opening route tab that contains the archive's current level, defaulting to the main route. */
export function resolveInitialEndingId(levelKey: string | null | undefined): number {
  if (!levelKey) return 0;
  for (const [id, levels] of Object.entries(ENDING_LEVELS)) {
    if (levels.includes(levelKey)) return Number(id);
  }
  return 0;
}
