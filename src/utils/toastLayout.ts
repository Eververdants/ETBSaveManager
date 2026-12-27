export const TOAST_GAP = 12;
export const TOAST_FALLBACK_HEIGHT = 64;
export const MAX_ACTIVE_TOASTS = 4;
export const TOAST_SWIPE_THRESHOLD = 72;
export const TOAST_SWIPE_VELOCITY = 0.45;

export interface ToastStackEntry {
  id: string;
  closing?: boolean;
}

export interface ToastStackLayout {
  positions: Map<string, number>;
  height: number;
}

export function layoutToastStack(
  items: readonly ToastStackEntry[],
  heights: ReadonlyMap<string, number>,
  previousPositions?: ReadonlyMap<string, number>,
  gap: number = TOAST_GAP,
): ToastStackLayout {
  const positions = new Map<string, number>();
  let cursor = 0;
  let activeCount = 0;
  let fallbackY = 0;

  for (const item of items) {
    if (item.closing) {
      positions.set(item.id, previousPositions?.get(item.id) ?? fallbackY);
      continue;
    }
    const height = heights.get(item.id) ?? TOAST_FALLBACK_HEIGHT;
    positions.set(item.id, cursor);
    fallbackY = cursor;
    cursor += height + gap;
    activeCount += 1;
  }

  return {
    positions,
    height: activeCount > 0 ? cursor - gap : 0,
  };
}

export function shouldDismissSwipe(deltaX: number, velocityPxPerMs: number): boolean {
  return Math.abs(deltaX) >= TOAST_SWIPE_THRESHOLD || Math.abs(velocityPxPerMs) >= TOAST_SWIPE_VELOCITY;
}
