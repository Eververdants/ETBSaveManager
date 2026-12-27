export const GAME_PATH_REASON_KEYS: Record<string, string> = {
  "path-not-found": "mods.gamePath.invalidPathNotFound",
  "not-a-game-root": "mods.gamePath.invalidNotGameRoot",
};

/** Tauri serializes AppError as {type, message}; surface the message, not the JSON. */
export function extractModErrorMessage(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === "object") {
    const message = (err as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
    try {
      return JSON.stringify(err);
    } catch {
      /* fall through */
    }
  }
  return String(err ?? "");
}
