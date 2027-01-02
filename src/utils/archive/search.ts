import type { ArchiveData } from "@/types";

export interface ArchiveSearchLabels {
  levelName: string;
  difficulty: string;
  difficultyLong: string;
  visibility: string;
}

export interface HighlightSegment {
  text: string;
  matched: boolean;
}

export function tokenizeSearchQuery(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * Scores an archive for space-separated AND tokens.
 * Lower scores are better; returns null when any token is unmatched.
 */
export function scoreArchiveMatch(archive: ArchiveData, tokens: string[], labels: ArchiveSearchLabels): number | null {
  if (tokens.length === 0) return 0;

  const name = archive.name.toLowerCase();
  const displayName = (archive.displayName ?? "").trim().toLowerCase();
  const primaryTitle = displayName || name;
  const levelKey = archive.currentLevel.toLowerCase();
  const levelName = labels.levelName.toLowerCase();
  const difficulty = labels.difficulty.toLowerCase();
  const difficultyLong = labels.difficultyLong.toLowerCase();
  const visibility = labels.visibility.toLowerCase();

  let total = 0;
  for (const token of tokens) {
    let tokenScore: number | null = null;
    if (primaryTitle === token || name === token) {
      tokenScore = 0;
    } else if (primaryTitle.startsWith(token) || name.startsWith(token)) {
      tokenScore = 4;
    } else if (primaryTitle.includes(token) || name.includes(token)) {
      tokenScore = 10;
    } else if (levelName.includes(token) || levelKey.includes(token)) {
      tokenScore = 24;
    } else if (difficulty.includes(token) || difficultyLong.includes(token)) {
      tokenScore = 32;
    } else if (visibility && visibility.includes(token)) {
      tokenScore = 40;
    }

    if (tokenScore === null) return null;
    total += tokenScore;
  }
  return total;
}

function timestampOf(value: string): number {
  const time = Date.parse(value);
  return Number.isNaN(time) ? 0 : time;
}

/** Ranks matches, or returns the most recently saved archives for an empty query. */
export function searchArchives(
  archives: ArchiveData[],
  query: string,
  getLabels: (archive: ArchiveData) => ArchiveSearchLabels,
  limit = 12,
): ArchiveData[] {
  const tokens = tokenizeSearchQuery(query);
  if (tokens.length === 0) {
    // Parse each timestamp once instead of inside the comparator (which runs O(n log n) times).
    const ranked = archives.map((archive) => ({ archive, time: timestampOf(archive.date) }));
    ranked.sort((a, b) => b.time - a.time || a.archive.name.localeCompare(b.archive.name));
    return ranked.slice(0, limit).map((item) => item.archive);
  }

  const scored: Array<{ archive: ArchiveData; score: number; time: number }> = [];
  for (const archive of archives) {
    const score = scoreArchiveMatch(archive, tokens, getLabels(archive));
    if (score !== null) scored.push({ archive, score, time: timestampOf(archive.date) });
  }
  scored.sort((a, b) => a.score - b.score || b.time - a.time);
  return scored.slice(0, limit).map((item) => item.archive);
}

/** Splits text into plain and highlighted runs without changing its casing. */
export function splitHighlightSegments(text: string, query: string): HighlightSegment[] {
  const needles = Array.from(new Set(tokenizeSearchQuery(query))).sort((a, b) => b.length - a.length);
  if (!text || needles.length === 0) return text ? [{ text, matched: false }] : [];

  const lower = text.toLowerCase();
  const segments: HighlightSegment[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    let matchIndex = -1;
    let matchNeedle = "";

    for (const needle of needles) {
      const index = lower.indexOf(needle, cursor);
      if (
        index !== -1 &&
        (matchIndex === -1 || index < matchIndex || (index === matchIndex && needle.length > matchNeedle.length))
      ) {
        matchIndex = index;
        matchNeedle = needle;
      }
    }

    if (matchIndex === -1) {
      segments.push({ text: text.slice(cursor), matched: false });
      break;
    }
    if (matchIndex > cursor) {
      segments.push({ text: text.slice(cursor, matchIndex), matched: false });
    }
    segments.push({ text: text.slice(matchIndex, matchIndex + matchNeedle.length), matched: true });
    cursor = matchIndex + matchNeedle.length;
  }

  return segments;
}
