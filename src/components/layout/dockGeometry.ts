/**
 * Shared dock state for the titlebar search capsule.
 *
 * Width is measured: the dock hugs its content (`w-max`), so the value exists only after
 * layout and changes with locale.
 *
 * Horizontal placement is NOT measured — a rect read lags a CSS transition by a frame.
 * The capsule derives the dock's centre analytically from the sidebar offset and animates
 * on the same curve, so the two stay welded mid-glide.
 *
 * `searchOpen` is the one piece the dock needs back from the search: while the capsule is
 * open the dock parks at the window centre and returns to its sidebar offset on close.
 */
let dockWidth = 0;
let searchOpen = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function publishDockWidth(width: number): void {
  if (Math.abs(width - dockWidth) < 0.5) return;
  dockWidth = width;
  notify();
}

export function getDockWidth(): number {
  return dockWidth;
}

export function publishDockSearchOpen(open: boolean): void {
  if (open === searchOpen) return;
  searchOpen = open;
  notify();
}

export function getDockSearchOpen(): boolean {
  return searchOpen;
}

/** One subscription covers both width and open state — both are dock-level signals. */
export function subscribeDockState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const subscribeDockWidth = subscribeDockState;
