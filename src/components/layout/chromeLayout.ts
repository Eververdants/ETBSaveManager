/** Shared geometry and motion tokens for the unified sidebar + titlebar chrome. */
export const SIDEBAR_LAYOUT = {
  collapsed: 64,
  expanded: 232,
  edge: 0,
} as const;

export const TITLEBAR_HEIGHT = 52;

export const CHROME_TRANSITION = "duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)]";
export const CHROME_MATERIAL = "bg-sidebar backdrop-blur-2xl backdrop-saturate-150";
