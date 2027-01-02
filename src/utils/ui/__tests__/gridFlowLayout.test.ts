import { describe, expect, it } from "vitest";
import { computeGridFlow, naturalGridWidth, type GridFlowOptions } from "@/utils/ui/gridFlowLayout";

/** Comfortable density at the app's default 1280px window. */
const OPTIONS: GridFlowOptions = { minColumnWidth: 248, gap: 16, ratio: 0.625 };

/** Pane widths for the default window: sidebar expanded → collapsed. */
const PANE_EXPANDED = 1000;
const PANE_COLLAPSED = 1168;
const CARDS = 12;

describe("naturalGridWidth", () => {
  it("tiles the default window exactly at both extremes", () => {
    const expanded = naturalGridWidth(PANE_EXPANDED, OPTIONS);
    expect(expanded.columns).toBe(3);
    expect(expanded.cardWidth).toBeCloseTo(322.6667, 3);

    const collapsed = naturalGridWidth(PANE_COLLAPSED, OPTIONS);
    expect(collapsed.columns).toBe(4);
    expect(collapsed.cardWidth).toBeCloseTo(280, 6);
  });

  it("never reports a card wider than the pane or a non-positive width", () => {
    for (let width = 240; width <= 2400; width += 7) {
      const { columns, cardWidth } = naturalGridWidth(width, OPTIONS);
      expect(columns).toBeGreaterThanOrEqual(1);
      expect(cardWidth).toBeGreaterThan(0);
      expect(columns * cardWidth + (columns - 1) * OPTIONS.gap).toBeCloseTo(width, 6);
    }
  });
});

/**
 * Both directions of the sidebar glide, sampled per frame with the card width
 * driven by the same curve as the pane (a straight line here is the harshest case:
 * the real tween is eased, so it moves the width *less* early on).
 */
function glide(fromPane: number, toPane: number, options: GridFlowOptions = OPTIONS) {
  const fromCard = naturalGridWidth(fromPane, options).cardWidth;
  const toCard = naturalGridWidth(toPane, options).cardWidth;
  const frames = [];
  for (let i = 0; i <= 60; i += 1) {
    const t = i / 60;
    frames.push({
      pane: fromPane + (toPane - fromPane) * t,
      card: fromCard + (toCard - fromCard) * t,
    });
  }
  return frames;
}

describe("computeGridFlow", () => {
  it("does not stretch cards just because there are fewer of them than columns", () => {
    // Two archives in the collapsed pane keep the four-column card width, the way
    // `auto-fill` left the trailing cells empty instead of stretching the pair.
    const layout = computeGridFlow(PANE_COLLAPSED, 280, 2, OPTIONS);
    expect(layout.columns).toBe(4);
    expect(layout.cardWidth).toBeCloseTo(280, 6);
    expect(layout.slots).toHaveLength(2);
  });

  it("never lets a near-resting width smuggle in an extra column", () => {
    for (let width = 240; width <= 2400; width += 7) {
      const natural = naturalGridWidth(width, OPTIONS);
      // A card a hair narrower than the resting cell is exactly what a tween hands
      // over on its last frame; without the cap that surplus would buy a column and
      // the row would push past the pane edge.
      const layout = computeGridFlow(width, Math.max(1, natural.cardWidth - 0.8), CARDS, OPTIONS);
      expect(layout.columns).toBeLessThanOrEqual(natural.columns);
      expect(
        layout.offsetX + layout.columns * layout.cardWidth + (layout.columns - 1) * OPTIONS.gap,
      ).toBeLessThanOrEqual(width + 0.001);
    }
  });
});

describe("glide geometry", () => {
  const EXPAND = glide(PANE_COLLAPSED, PANE_EXPANDED); // 1168 → 1000, cards 280 → 322.67
  const COLLAPSE = glide(PANE_EXPANDED, PANE_COLLAPSED); // 1000 → 1168, cards 322.67 → 280

  it("expanding only ever grows the cards (the 先变小再变大 bug)", () => {
    let previous = 0;
    for (const frame of EXPAND) {
      const { cardWidth } = computeGridFlow(frame.pane, frame.card, CARDS, OPTIONS);
      expect(cardWidth).toBeGreaterThanOrEqual(previous);
      previous = cardWidth;
    }
  });

  it("collapsing only ever shrinks the cards", () => {
    let previous = Infinity;
    for (const frame of COLLAPSE) {
      const { cardWidth } = computeGridFlow(frame.pane, frame.card, CARDS, OPTIONS);
      expect(cardWidth).toBeLessThanOrEqual(previous);
      previous = cardWidth;
    }
  });

  it("keeps the visible gap exactly `gap` on every frame in both directions", () => {
    for (const frames of [EXPAND, COLLAPSE]) {
      for (const frame of frames) {
        const layout = computeGridFlow(frame.pane, frame.card, CARDS, OPTIONS);
        for (const slot of layout.slots) {
          const neighbour = layout.slots.find((s) => s.row === slot.row && s.col === slot.col + 1);
          if (!neighbour) continue;
          const gapSeen = neighbour.x - (slot.x + layout.cardWidth);
          expect(gapSeen).toBeCloseTo(OPTIONS.gap, 6);
        }
      }
    }
  });

  it("never lets a card cross the pane edge while expanding", () => {
    for (const frame of EXPAND) {
      const layout = computeGridFlow(frame.pane, frame.card, CARDS, OPTIONS);
      for (const slot of layout.slots) {
        expect(slot.x).toBeGreaterThanOrEqual(-1e-6);
        expect(slot.x + layout.cardWidth).toBeLessThanOrEqual(frame.pane + 1e-6);
      }
    }
  });

  it("never lets two cards overlap", () => {
    for (const frames of [EXPAND, COLLAPSE]) {
      for (const frame of frames) {
        const layout = computeGridFlow(frame.pane, frame.card, CARDS, OPTIONS);
        for (let a = 0; a < layout.slots.length; a += 1) {
          for (let b = a + 1; b < layout.slots.length; b += 1) {
            const one = layout.slots[a];
            const two = layout.slots[b];
            if (one.row !== two.row) continue;
            expect(Math.abs(two.x - one.x)).toBeGreaterThanOrEqual(layout.cardWidth);
          }
        }
      }
    }
  });

  it("only drops the column count while expanding, and only raises it while collapsing", () => {
    let last = Infinity;
    for (const frame of EXPAND) {
      const { columns } = computeGridFlow(frame.pane, frame.card, CARDS, OPTIONS);
      expect(columns).toBeLessThanOrEqual(last);
      last = columns;
    }
    let next = 0;
    for (const frame of COLLAPSE) {
      const { columns } = computeGridFlow(frame.pane, frame.card, CARDS, OPTIONS);
      expect(columns).toBeGreaterThanOrEqual(next);
      next = columns;
    }
    // And the glide really does change the column count, otherwise the test above
    // would pass trivially without exercising the flip.
    expect(EXPAND[0] && computeGridFlow(EXPAND[0].pane, EXPAND[0].card, CARDS, OPTIONS).columns).toBe(4);
    expect(EXPAND[60] && computeGridFlow(EXPAND[60].pane, EXPAND[60].card, CARDS, OPTIONS).columns).toBe(3);
  });

  it("centres the last row instead of leaving it ragged", () => {
    const layout = computeGridFlow(1080, 300, 12, OPTIONS);
    const firstRow = layout.slots.filter((slot) => slot.row === 0);
    const totalWidth = firstRow.length * layout.cardWidth + (firstRow.length - 1) * OPTIONS.gap;
    expect(layout.offsetX).toBeCloseTo((1080 - totalWidth) / 2, 6);
    expect(layout.offsetX).toBeGreaterThanOrEqual(0);
  });

  it("keeps the container height equal to what the rows actually occupy", () => {
    const layout = computeGridFlow(1000, 322.6667, CARDS, OPTIONS);
    const rows = Math.ceil(CARDS / layout.columns);
    expect(layout.height).toBeCloseTo(rows * layout.rowHeight + (rows - 1) * OPTIONS.gap, 6);
    for (const slot of layout.slots) {
      expect(slot.y + layout.rowHeight).toBeLessThanOrEqual(layout.height + 1e-6);
    }
  });

  it("adds a fixed chrome height on top of the proportional cover height", () => {
    const withFooter = { ...OPTIONS, ratio: 9 / 16, extraHeight: 88 };
    const layout = computeGridFlow(1120, 256, 12, withFooter);
    expect(layout.rowHeight).toBeCloseTo(256 * (9 / 16) + 88, 6);
    expect(layout.slots[3]?.y).toBe(0);
    const rowTwo = layout.slots.find((slot) => slot.row === 1);
    expect(rowTwo?.y).toBeCloseTo(layout.rowHeight + OPTIONS.gap, 6);
  });
});

/**
 * Compact density. Its own minimum column width is the one number that decides
 * whether expanding the sidebar grows the cards. If it is small enough to still fit
 * the same number of columns in the narrower pane, the column count never drops and
 * every card is simply squeezed — the cards shrink as the sidebar opens, the opposite
 * of every other density. The value therefore has to sit in the window where the
 * collapsed pane fits one more column than the expanded one (`190.4 < min ≤ 224` for
 * the default window), and these tests pin that down so a later tweak cannot quietly
 * flip the direction again.
 */
const COMPACT: GridFlowOptions = { minColumnWidth: 212, gap: 12, ratio: 0.625 };

describe("compact density", () => {
  it("drops a column when the pane narrows, so opening the sidebar grows the cards", () => {
    const expanded = naturalGridWidth(PANE_EXPANDED, COMPACT);
    const collapsed = naturalGridWidth(PANE_COLLAPSED, COMPACT);

    expect(expanded.columns).toBe(4);
    expect(collapsed.columns).toBe(5);
    expect(expanded.cardWidth).toBeGreaterThan(collapsed.cardWidth);
  });

  it("grows the cards monotonically while the sidebar opens, like the roomy density", () => {
    const frames = glide(PANE_COLLAPSED, PANE_EXPANDED, COMPACT);
    for (let i = 1; i < frames.length; i += 1) {
      const previous = frames[i - 1];
      const frame = frames[i];
      if (!previous || !frame) continue;
      expect(frame.card).toBeGreaterThanOrEqual(previous.card - 1e-6);
    }

    let next = 99;
    for (const frame of frames) {
      const { columns } = computeGridFlow(frame.pane, frame.card, CARDS, COMPACT);
      expect(columns).toBeLessThanOrEqual(next);
      next = columns;
    }
    // The flip has to actually happen, or both loops above pass trivially.
    expect(frames[0] && computeGridFlow(frames[0].pane, frames[0].card, CARDS, COMPACT).columns).toBe(5);
    expect(frames[60] && computeGridFlow(frames[60].pane, frames[60].card, CARDS, COMPACT).columns).toBe(4);
  });

  it("always fits at least as many columns as the roomy density", () => {
    // What makes it compact is the column count, not the card width: with the smaller
    // gap a compact card can be a couple of pixels wider than a roomy one when both
    // land on the same count.
    for (let width = 240; width <= 2400; width += 7) {
      expect(naturalGridWidth(width, COMPACT).columns).toBeGreaterThanOrEqual(naturalGridWidth(width, OPTIONS).columns);
    }
  });
});
