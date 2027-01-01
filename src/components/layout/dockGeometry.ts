/**
 * Live width of the bottom archive dock, published by the dock and consumed
 * imperatively by the titlebar search capsule.
 *
 * Only the width needs measuring: the dock hugs its content (`w-max`), so the value
 * exists only after layout and changes with locale. Its horizontal centre is NOT
 * measured — a rect read lags a CSS transition by a frame. It is derived analytically
 * from the sidebar offset, and both sides animate on the same curve.
 *
 * The dock never reacts to the search: opening the capsule leaves it untouched.
 */
let dockWidth = 0;
const listeners = new Set<() => void>();

export function publishDockWidth(width: number): void {
  if (Math.abs(width - dockWidth) < 0.5) return;
  dockWidth = width;
  for (const listener of listeners) listener();
}

export function getDockWidth(): number {
  return dockWidth;
}

export function subscribeDockWidth(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
