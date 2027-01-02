import type { NexusMod } from "@/services/mods/nexusService";

export type NexusSortMode = "downloads" | "updated";

export interface NexusFilterOptions {
  query?: string;
  tag?: string | null;
  favoritesOnly?: boolean;
  favorites?: readonly number[];
  sort?: NexusSortMode;
}

export interface NexusTagOption {
  name: string;
  count: number;
}

const NOISE_TAGS = new Set(["English", "Chinese", "Japanese"]);

/** Pick a descriptive tag first so a language tag never hides the actual type. */
export function primaryNexusTag(tags: readonly string[]): string | null {
  return tags.find((tag) => tag && !NOISE_TAGS.has(tag)) ?? tags[0] ?? null;
}

function matchesQuery(mod: NexusMod, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true;
  const haystack = [mod.name, mod.author ?? "", mod.summary ?? "", mod.version ?? "", ...mod.tags]
    .join("\n")
    .toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

/** Local-only catalog query: never triggers a Nexus request. */
export function filterNexusMods(mods: readonly NexusMod[], options: NexusFilterOptions = {}): NexusMod[] {
  const tokens = (options.query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const tag = options.tag ?? null;
  const favoriteIds = options.favoritesOnly ? new Set(options.favorites ?? []) : null;
  const sort = options.sort ?? "downloads";

  const matched = mods.filter((mod) => {
    if (tag && !mod.tags.includes(tag)) return false;
    if (favoriteIds && !favoriteIds.has(mod.mod_id)) return false;
    return matchesQuery(mod, tokens);
  });

  return [...matched].sort((a, b) => {
    if (sort === "updated") {
      return b.updated_ts - a.updated_ts || b.downloads - a.downloads || a.name.localeCompare(b.name);
    }
    return b.downloads - a.downloads || b.endorsements - a.endorsements || a.name.localeCompare(b.name);
  });
}

export function formatNexusRelativeTime(tsSeconds: number, locale: string, nowMs = Date.now()): string {
  if (!tsSeconds) return "";
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const diffMs = tsSeconds * 1000 - nowMs;
  const abs = Math.abs(diffMs);
  const MINUTE = 60 * 1000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;
  const MONTH = 30 * DAY;
  const YEAR = 365 * DAY;
  // Truncate toward zero so 59.6 minutes stays "59 minutes ago" instead of
  // rounding up to a nonsensical "60 minutes ago".
  if (abs < HOUR) return relative.format(Math.trunc(diffMs / MINUTE), "minute");
  if (abs < DAY) return relative.format(Math.trunc(diffMs / HOUR), "hour");
  if (abs < MONTH) return relative.format(Math.trunc(diffMs / DAY), "day");
  if (abs < YEAR) return relative.format(Math.trunc(diffMs / MONTH), "month");
  return relative.format(Math.trunc(diffMs / YEAR), "year");
}

export function collectNexusTagOptions(mods: readonly NexusMod[], labelOf: (tag: string) => string): NexusTagOption[] {
  const counts = new Map<string, number>();
  for (const mod of mods) {
    for (const name of new Set(mod.tags)) {
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort(
      (a, b) => b.count - a.count || labelOf(a.name).localeCompare(labelOf(b.name)) || a.name.localeCompare(b.name),
    );
}
