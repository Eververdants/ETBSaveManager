export type GuideTone = "done" | "active" | "pending" | "error";

export interface GuideStepState {
  loginDone: boolean;
  started: boolean;
  downloading: boolean;
  completed: boolean;
  failed: boolean;
}

export function resolveGuideTones(state: GuideStepState): [GuideTone, GuideTone, GuideTone] {
  const step1: GuideTone = state.loginDone ? "done" : "active";
  const step2: GuideTone = state.started ? "done" : state.loginDone ? "active" : "pending";
  const step3: GuideTone = state.completed ? "done" : state.failed ? "error" : state.downloading ? "active" : "pending";
  return [step1, step2, step3];
}

export function resolveGuideActiveIndex(tones: readonly GuideTone[]): number {
  const active = tones.indexOf("active");
  if (active !== -1) return active;
  const error = tones.indexOf("error");
  if (error !== -1) return error;
  const firstPending = tones.indexOf("pending");
  return firstPending === -1 ? tones.length - 1 : firstPending;
}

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
