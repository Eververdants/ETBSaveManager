/**
 * React i18n loader.
 *
 * Lightweight reactive translation store (zustand) that loads the same
 * locale JSON packs from ./locales and exposes a vue-i18n compatible t()
 * API (dotted keys, {param} interpolation, fallback strings, te()).
 */
import { create } from "zustand";
import storage from "@/services/storageService";

export const SUPPORTED_LOCALES = ["zh-CN", "zh-TW", "en-US"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

type Messages = Record<string, unknown>;

const localeLoaders: Record<SupportedLocale, () => Promise<{ default: Messages }>> = {
  "zh-CN": () => import("./locales/zh-CN/index"),
  "zh-TW": () => import("./locales/zh-TW/index"),
  "en-US": () => import("./locales/en-US/index"),
};

const messagesCache: Record<string, Messages> = {};

export interface I18nState {
  locale: string;
  messages: Record<string, Messages>;
}

export const useI18nStore = create<I18nState>(() => ({
  locale: "zh-CN",
  messages: {},
}));

const getUserLocale = (): SupportedLocale => {
  let saved: string | null = null;
  try {
    saved = (storage.getItem("locale") as string) || (storage.getItem("language") as string);
  } catch {
    saved = null;
  }
  if (saved && (SUPPORTED_LOCALES as readonly string[]).includes(saved)) {
    return saved as SupportedLocale;
  }
  const lang = typeof navigator !== "undefined" ? navigator.language || "zh-CN" : "zh-CN";
  if (["zh-TW", "zh-HK", "zh-MO"].includes(lang)) return "zh-TW";
  if (lang.startsWith("zh")) return "zh-CN";
  if (lang.startsWith("en")) return "en-US";
  return "zh-CN";
};

const loadLocaleMessages = async (locale: SupportedLocale): Promise<Messages> => {
  if (messagesCache[locale]) return messagesCache[locale];
  const mod = await localeLoaders[locale]();
  messagesCache[locale] = mod.default;
  return mod.default;
};

function lookup(messages: Messages | undefined, key: string): unknown {
  if (!messages) return undefined;
  const parts = key.split(".");
  let cur: unknown = messages;
  for (const part of parts) {
    if (cur && typeof cur === "object" && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

function interpolate(template: string, params?: Record<string, unknown>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    params[name] !== undefined && params[name] !== null ? String(params[name]) : match,
  );
}

/** Translate a key with optional fallback string or interpolation params. */
export function t(key: string, ...args: unknown[]): string {
  const { locale, messages } = useI18nStore.getState();
  let fallback: string | undefined;
  let params: Record<string, unknown> | undefined;
  for (const arg of args) {
    if (typeof arg === "string") fallback = arg;
    else if (arg && typeof arg === "object") params = arg as Record<string, unknown>;
  }

  let raw = lookup(messages[locale], key);
  if (raw === undefined) raw = lookup(messages["en-US"], key);
  if (raw === undefined) return fallback ?? key;
  if (typeof raw !== "string") return fallback ?? key;
  return interpolate(raw, params);
}

export function te(key: string): boolean {
  const { locale, messages } = useI18nStore.getState();
  return lookup(messages[locale], key) !== undefined;
}

export function useI18n(): { t: typeof t; te: typeof te; locale: string } {
  const locale = useI18nStore((s) => s.locale);
  return { t, te, locale };
}

let initPromise: Promise<void> | null = null;

/** Load the active locale (and start preloading the remaining locales). */
export const createI18nInstance = async (): Promise<void> => {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const locale = getUserLocale();
    const messages = await loadLocaleMessages(locale);
    useI18nStore.setState({ locale, messages: { [locale]: messages } });

    const loadRemaining = async (): Promise<void> => {
      for (const loc of SUPPORTED_LOCALES) {
        if (loc === locale) continue;
        const msgs = await loadLocaleMessages(loc);
        useI18nStore.setState((state) => ({ messages: { ...state.messages, [loc]: msgs } }));
      }
    };
    const schedule = typeof requestIdleCallback !== "undefined" ? requestIdleCallback : (fn: () => void) => setTimeout(fn, 0);
    schedule(() => void loadRemaining());
  })();
  return initPromise;
};

let switchSequence = 0;

export const switchLanguage = async (newLocale: string): Promise<boolean> => {
  if (!(SUPPORTED_LOCALES as readonly string[]).includes(newLocale)) return false;
  const seq = ++switchSequence;
  const msgs = await loadLocaleMessages(newLocale as SupportedLocale);
  if (seq !== switchSequence) return false;
  useI18nStore.setState((state) => ({
    locale: newLocale,
    messages: { ...state.messages, [newLocale]: msgs },
  }));
  storage.setItem("locale", newLocale);
  storage.setItem("language", newLocale);
  window.dispatchEvent(new CustomEvent("language-changed", { detail: { locale: newLocale } }));
  return true;
};

export const getCurrentLanguage = (): string => useI18nStore.getState().locale;

export const getReleaseNotesData = async (locale?: string): Promise<unknown> => {
  const target = locale || getCurrentLanguage();
  try {
    switch (target) {
      case "zh-CN":
        return (await import("./locales/release-notes.zh-CN.json")).default;
      case "zh-TW":
        return (await import("./locales/release-notes.zh-TW.json")).default;
      case "en-US":
        return (await import("./locales/release-notes.en-US.json")).default;
      default:
        return (await import("./locales/release-notes.zh-CN.json")).default;
    }
  } catch {
    return null;
  }
};

export const preloadI18n = (): Promise<void> => createI18nInstance();

export default {
  createI18nInstance,
  switchLanguage,
  getCurrentLanguage,
  getReleaseNotesData,
  preloadI18n,
};
