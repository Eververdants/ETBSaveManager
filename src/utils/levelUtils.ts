import { t, te } from "@/i18n/loader";

/** Get the image path for a level key. */
export function getLevelImage(levelKey: string): string {
  return `/images/ETB/${levelKey}.webp`;
}

/** Get display name for a level key from i18n (falls back to the key). */
export function getLevelName(levelKey: string): string {
  const translationKey = `LevelName_Display.${levelKey}`;
  return te(translationKey) ? t(translationKey) : levelKey;
}

/** React hook version (kept for API familiarity). */
export function useLevelUtils() {
  return { getLevelName };
}
