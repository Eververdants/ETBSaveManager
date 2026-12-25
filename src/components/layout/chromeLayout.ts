/**
 * Shared geometry and motion tokens for the unified sidebar + titlebar chrome.
 *
 * ── Spacing system (4px grid) ────────────────────────────────────────────
 * Tiers: 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64
 *
 * 1. Same level, same kind, same tier — one tier per element class:
 *      nav rows 32 tall, row gap 4, nav gutter 12
 *      search surface 12 → list 8 → row 8 → icon/label 4
 *      dock row 48, toolbar inset 8, control gap 4, action gap 8
 *      toolbar controls 32, intra-group gap 4, inter-group gap 4–8
 *      card surface padding 16, text line gap 4
 * 2. Step down from outside in — page 24 → panel 16 → group 12 → control 8 → icon/label 4.
 * 3. Proximity — group first, then space: 4–8 inside a compact control cluster,
 *    12–16 between groups, 24–32 between page-level sections.
 * 4. Visible edges only — audit the whitespace you can actually see. Borders and
 *    baselines never earn an extra step; the four insets of a surface share a tier.
 *
 * Tailwind steps map 1:1 onto this scale (p-1 = 4px … p-16 = 64px), so components
 * use numeric utilities and only fall back to arbitrary values when a computed
 * length cannot be expressed as a step.
 */
export const SPACE = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

export const SIDEBAR_LAYOUT = {
  collapsed: 64,
  expanded: 232,
  edge: 0,
} as const;

/** Titlebar is 56 so a 32px control lands on a 12px inset and every vertical
 *  gap around the search capsule stays on the 4px grid (12 closed / 8 open). */
export const TITLEBAR_HEIGHT = 56;

/** Titlebar search capsule — one closed bar and one expanded results surface. */
export const SEARCH_LAYOUT = {
  closedHeight: 32,
  closedWidth: 248,
  rowHeight: 40,
  contentInset: 12,
  clusterWidth: 56,
  resultRowHeight: 56,
  resultListPadding: 8,
  resultGap: 8,
  emptyInnerHeight: 176,
  maxWidth: 540,
  maxResults: 5,
  radius: 16,
} as const;

/** Archive-list dock — content width + 8px on all four sides. */
export const DOCK_LAYOUT = {
  rowHeight: 48,
  radius: 16,
} as const;

export const CHROME_TRANSITION = "duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)]";
export const CHROME_MATERIAL = "bg-sidebar backdrop-blur-2xl backdrop-saturate-150";
