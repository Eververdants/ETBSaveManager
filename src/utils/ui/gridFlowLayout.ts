/**
 * Geometry for the archive grid.
 *
 * Kept pure and separate from the hook so the one property that matters can be
 * proven by a unit test instead of by sampling animation frames: for any monotonic
 * pane glide, the card width is monotonic and the visible gap is exactly `gap`.
 *
 * CSS `repeat(auto-fill, minmax(…))` cannot satisfy that. It derives the cell width
 * from the pane's live width and re-flows the column count from it, so while the
 * pane grows the cell walks 322 → 248 → 336 → 322 (its reference goes down before
 * it goes up) and cards must follow. Here the column count is derived *from* the
 * card width instead of the other way round, so a column flip can only move cards
 * around; it can never resize them.
 */

export interface GridFlowOptions {
  /** Narrowest column the design allows. */
  minColumnWidth: number;
  /** Column and row gap in px. */
  gap: number;
  /** Card height ÷ card width. */
  ratio: number;
  /** Fixed pixel chrome (e.g. meta bar below a 16:9 cover) added on top of the proportional part. */
  extraHeight?: number;
}

export interface GridFlowSlot {
  x: number;
  y: number;
  col: number;
  row: number;
}

export interface GridFlowLayout {
  columns: number;
  /** Visual card width the layout was computed for. */
  cardWidth: number;
  /** Left inset so the last row sits centred instead of ragged. */
  offsetX: number;
  rowHeight: number;
  height: number;
  slots: GridFlowSlot[];
}

/**
 * Columns and card width that fill `paneWidth` exactly, for a static layout.
 *
 * This is the resting state: cards tile the pane edge to edge with `gap` between
 * them and no centring inset.
 */
export function naturalGridWidth(paneWidth: number, options: GridFlowOptions): { columns: number; cardWidth: number } {
  const { minColumnWidth, gap } = options;
  const track = Math.max(1, minColumnWidth);
  const columns = Math.max(1, Math.floor((paneWidth + gap) / (track + gap)));
  const cardWidth = (paneWidth - (columns - 1) * gap) / columns;
  return { columns, cardWidth: Math.max(1, cardWidth) };
}

/**
 * Full geometry for a given card width.
 *
 * `visualWidth` is the animated width, which during a glide is *not* the width the
 * pane would naturally give — that is the whole point: the column count has to
 * follow the cards, not the other way round.
 */
export function computeGridFlow(
  paneWidth: number,
  visualWidth: number,
  count: number,
  options: GridFlowOptions,
): GridFlowLayout {
  const { gap, ratio, extraHeight = 0 } = options;
  const cardWidth = Math.max(1, visualWidth);
  // Half a pixel of slack: a tween lands on 280.00, and a stray 280.004 must not
  // leave the grid one column short for a frame.
  const columnsFromCard = Math.floor((paneWidth + gap) / (cardWidth - 0.5 + gap));
  // Capped by the resting column count, never by the card count. Without the cap a
  // card rendered a hair narrower than a cell could smuggle in an extra column and
  // the cell would snap back wider than the card — the exact reverse motion this
  // layout exists to remove. Without the card-count exception the opposite happens:
  // two archives in a four-column pane would each be stretched half the pane wide,
  // where `auto-fill` left the empty cells in place. `columns` therefore describes
  // the pane; only `slots` is limited by `count`.
  const columns = Math.max(
    1,
    Math.min(Math.max(1, naturalGridWidth(paneWidth, options).columns), Math.max(1, columnsFromCard)),
  );
  const rowWidth = columns * cardWidth + (columns - 1) * gap;
  const offsetX = Math.max(0, (paneWidth - rowWidth) / 2);
  const rowHeight = cardWidth * ratio + extraHeight;
  const rows = Math.max(1, Math.ceil(Math.max(1, count) / columns));
  const height = count > 0 ? rows * (rowHeight + gap) - gap : 0;

  const slots: GridFlowSlot[] = [];
  for (let index = 0; index < count; index += 1) {
    const col = index % columns;
    const row = Math.floor(index / columns);
    slots.push({
      x: offsetX + col * (cardWidth + gap),
      y: row * (rowHeight + gap),
      col,
      row,
    });
  }

  return { columns, cardWidth, offsetX, rowHeight, height, slots };
}
