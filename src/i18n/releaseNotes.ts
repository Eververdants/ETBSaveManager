export interface ReleaseNoteGroup {
  key: string;
  labelKey: string;
  fallbackLabel: string;
  items: string[];
}

export interface ReleaseNotesModel {
  version: string;
  date: string;
  title: string;
  groups: ReleaseNoteGroup[];
}

function cleanStrings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}

function legacyItems(record: Record<string, unknown>): string[] {
  const items = cleanStrings(record.items);
  if (items.length > 0) return items;
  const changes = cleanStrings(record.changes);
  if (changes.length > 0) return changes;
  return typeof record.content === "string" && record.content.trim() ? [record.content] : [];
}

/** Normalize bundled release-note JSON and older section/note formats. */
export function parseReleaseNotes(raw: unknown): ReleaseNotesModel {
  if (!raw || typeof raw !== "object") {
    return { version: "", date: "", title: "", groups: [] };
  }

  const record = raw as Record<string, unknown>;
  const version = typeof record.version === "string" ? record.version.replace(/^v/i, "") : "";
  const date = typeof record.date === "string" ? record.date : "";
  const title = typeof record.title === "string" ? record.title : "";
  const groups: ReleaseNoteGroup[] = [];

  if (record.categories && typeof record.categories === "object" && !Array.isArray(record.categories)) {
    for (const [key, value] of Object.entries(record.categories as Record<string, unknown>)) {
      const items = cleanStrings(value);
      if (items.length > 0) {
        groups.push({ key, labelKey: `categories.${key}`, fallbackLabel: key, items });
      }
    }
    if (groups.length > 0) return { version, date, title, groups };
  }

  if (Array.isArray(record.sections) || Array.isArray(record.notes)) {
    const list = (record.sections ?? record.notes) as unknown[];
    list.forEach((entry, index) => {
      if (!entry || typeof entry !== "object") return;
      const item = entry as Record<string, unknown>;
      const items = legacyItems(item);
      const label = String(item.title ?? item.version ?? `#${index + 1}`);
      if (items.length > 0) {
        groups.push({ key: label, labelKey: "", fallbackLabel: label, items });
      }
    });
    return { version, date, title, groups };
  }

  for (const [key, value] of Object.entries(record)) {
    if (["version", "date", "title", "type"].includes(key)) continue;
    const items = Array.isArray(value) ? cleanStrings(value) : [];
    if (items.length > 0) {
      groups.push({ key, labelKey: `categories.${key}`, fallbackLabel: key, items });
    }
  }

  return { version, date, title, groups };
}
