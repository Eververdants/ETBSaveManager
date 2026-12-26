/**
 * Radius scale — the single source of truth for corner geometry used from JS.
 *
 * Mirrors the `--radius-*` tokens in src/styles/tailwind.css and the rules in
 * docs/design/radius.md. Base unit: 4px, six shapes only.
 *
 * Do not add a step here without adding the matching CSS token (and vice
 * versa): `scripts/check-radius.mjs` enforces parity.
 */
export const RADIUS = {
  /** Inline marks, kbd caps, glyph boxes up to 20px. */
  mark: 4,
  /** Chips, icon boxes, thumbnails up to 64px, 18–32px controls. */
  control: 8,
  /** Segmented tracks, action capsules, result rows, medium nests. */
  group: 12,
  /** Cards, dock, search capsule/panel, floating menus. */
  surface: 16,
  /** Modals, drawers, notifications. */
  sheet: 24,
  /** True capsules and circles. */
  pill: 9999,
} as const;
