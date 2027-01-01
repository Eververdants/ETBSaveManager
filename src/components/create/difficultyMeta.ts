import type { DifficultyValue } from "@/domain/archive/creation";

/** Same hue mapping as ArchiveCard so preview and archive list agree at a glance. */
export const DIFFICULTY_DOT_CLASS: Record<DifficultyValue, string> = {
  easy: "bg-emerald-500",
  normal: "bg-sky-500",
  hard: "bg-amber-500",
  nightmare: "bg-rose-500",
};
