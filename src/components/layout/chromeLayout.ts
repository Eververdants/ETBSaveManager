import { RADIUS } from "@/styles/radius";

/**
 * Shared geometry and motion tokens for the unified sidebar + titlebar chrome.
 *
 * ── Spacing system (4px grid) ────────────────────────────────────────────
 * Tiers: 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64
 *
 * ── Radius system (4px base) ─────────────────────────────────────────────
 * mark 4 · control 8 · group 12 · surface 16 · sheet 24 · pill
 * Components use `rounded-mark|control|group|surface|sheet|pill`; JS geometry
 * reads RADIUS from src/styles/radius.ts. See docs/design/radius.md.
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

/**
 * The content pane's rounded top-left corner, where it tucks into the chrome.
 *
 * The radius is derived, not picked. The first archive card sits one page
 * gutter (24) in from both edges of the pane and carries a 16px radius, so its
 * corner arc is centred 40px in from each edge. Giving the pane the same 40px
 * radius puts both arcs on one centre — and only then is the gap between them
 * an even 24px the whole way round the curve. A smaller pane radius pinches
 * that gap at the diagonal; a larger one flares it open.
 *
 * Rule: paneRadius = pageGutter + cardRadius. Change either and this follows.
 */
export const CONTENT_WELL = {
  radius: SPACE[6] + RADIUS.surface,
  gutter: SPACE[6],
  cardRadius: RADIUS.surface,
} as const;

/**
 * Titlebar search capsule — one closed bar and one expanded results surface.
 *
 * The radius is fixed at `surface` for both states because the same element
 * morphs between them: animating the radius with height would break rule 8.
 * At the closed 32px height, 16 happens to read as a capsule; that is a
 * consequence of the fixed surface radius, not a second shape.
 */
export const SEARCH_LAYOUT = {
  closedHeight: 32,
  closedWidth: 248,
  rowHeight: 40,
  contentInset: 12,
  clusterWidth: 80,
  resultRowHeight: 56,
  resultListPadding: 8,
  resultGap: 8,
  emptyInnerHeight: 176,
  maxWidth: 540,
  maxResults: 5,
  radius: RADIUS.surface,
} as const;

/** Archive-list dock — content width + 8px on all four sides. */
export const DOCK_LAYOUT = {
  rowHeight: 48,
  radius: RADIUS.surface,
} as const;

/**
 * The chrome's glide, as CSS and as the numbers JS needs.
 *
 * Anything that must stay welded to the pane while it slides — the archive grid's
 * card width, for one — has to travel on exactly these values, otherwise it
 * finishes early or late and the mismatch reads as a hitch. The class below is a
 * literal because Tailwind only sees classes that appear verbatim in source; the
 * three constants must be kept in sync by hand.
 */
export const CHROME_TRANSITION = "duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)]";
export const CHROME_DURATION_MS = 240;
export const CHROME_EASING = "cubic-bezier(0.32,0.72,0,1)";

/** Modal overlay/panel transitions in animations.css; exits are shorter than entries. */
export const MODAL_ENTER_MS = 240;
export const MODAL_EXIT_MS = 180;

/**
 * The one chrome surface shared by the sidebar and the titlebar.
 *
 * The themes define --sidebar-bg as the canvas colour at 92% alpha, so a blurred
 * backdrop used to be the only thing separating the chrome from the page — and
 * over a flat canvas a blur paints nothing anyway. Instead the chrome gets a
 * real tonal step (`bg-sidebar-surface`, mixed per theme toward the foreground),
 * which is what actually reads as "shell" at a glance, at zero compositing cost.
 * The content pane curves into it (see App's rounded top-left corner).
 */
export const CHROME_MATERIAL = "bg-sidebar-surface";
