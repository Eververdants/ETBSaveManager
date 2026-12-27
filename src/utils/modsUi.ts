export const GAME_PATH_REASON_KEYS: Record<string, string> = {
  "path-not-found": "mods.gamePath.invalidPathNotFound",
  "not-a-game-root": "mods.gamePath.invalidNotGameRoot",
};

type Translate = (key: string, params?: Record<string, unknown>) => string;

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

/** Map stable Rust validation/IO codes to readable localized messages. */
export function resolveModErrorMessage(err: unknown, t: Translate): string {
  const raw = extractModErrorMessage(err).replace(/^Validation error:\s*/i, "");
  const reasonKey = GAME_PATH_REASON_KEYS[raw.trim()];
  if (reasonKey) return t(reasonKey);
  if (raw.includes("permission-denied") || /denied|permission|占用|access/i.test(raw)) {
    return t("mods.errors.permissionDenied");
  }
  if (raw.includes("invalid-game-root")) return t("mods.errors.invalidGameRoot");
  if (raw.includes("ue4ss-not-installed")) return t("mods.errors.ue4ssNotInstalled");
  if (raw.includes("nsu-not-installed")) return t("mods.errors.nsuNotInstalled");
  if (/network|fetch|request|dns/i.test(raw)) return t("mods.errors.network", { error: raw });
  return raw || t("mods.errors.invalidGameRoot");
}

/** Normalize release tags (`v1.2.3` or `1.2.3`) to one `v1.2.3` display form. */
export function formatModVersion(version: string | null | undefined): string | null {
  const value = version?.trim().replace(/^v+/i, "");
  return value ? `v${value}` : null;
}
