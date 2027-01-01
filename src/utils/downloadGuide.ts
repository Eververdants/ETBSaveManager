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
