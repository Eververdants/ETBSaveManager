/**
 * React i18n entry point.
 */
import releaseNotesZhCN from "./locales/release-notes.zh-CN.json";
import releaseNotesEnUS from "./locales/release-notes.en-US.json";
import releaseNotesZhTW from "./locales/release-notes.zh-TW.json";

export {
  createI18nInstance,
  switchLanguage,
  getCurrentLanguage,
  getReleaseNotesData,
  SUPPORTED_LOCALES,
  t,
  te,
  useI18n,
  useI18nStore,
} from "./loader";

interface ReleaseNotesData {
  version: string;
  [key: string]: unknown;
}

export const releaseNotesData: Record<string, ReleaseNotesData> = {
  "zh-CN": releaseNotesZhCN as ReleaseNotesData,
  "zh-TW": releaseNotesZhTW as ReleaseNotesData,
  "en-US": releaseNotesEnUS as ReleaseNotesData,
};
