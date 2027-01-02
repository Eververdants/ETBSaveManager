import type { NexusFileEntry } from "@/services/mods/nexusService";

/** MAIN first, then newest uploads; never mutates the API result. */
export function sortNexusFiles(files: readonly NexusFileEntry[]): NexusFileEntry[] {
  return [...files].sort((a, b) => {
    const mainDelta = Number(b.category === "MAIN") - Number(a.category === "MAIN");
    if (mainDelta !== 0) return mainDelta;
    return b.uploaded_ts - a.uploaded_ts || b.downloads - a.downloads || a.name.localeCompare(b.name);
  });
}

/** The file a user most likely came to get, from an already-sorted or raw list. */
export function mainNexusFile(files: readonly NexusFileEntry[]): NexusFileEntry | null {
  return files.find((file) => file.category === "MAIN") ?? files[0] ?? null;
}

/** KB as reported by Nexus → compact KB / MB / GB. */
export function formatNexusFileSize(kb: number | null | undefined): string {
  if (!kb || kb <= 0) return "—";
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${Number(mb.toFixed(mb >= 10 ? 0 : 1))} MB`;
  const gb = mb / 1024;
  return `${Number(gb.toFixed(gb >= 10 ? 0 : 1))} GB`;
}

/** Nexus files tab, skipping straight past the overview tab to downloads. */
export function nexusFilesUrl(pageUrl: string): string {
  return `${pageUrl}${pageUrl.includes("?") ? "&" : "?"}tab=files`;
}
