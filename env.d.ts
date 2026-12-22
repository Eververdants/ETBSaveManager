/// <reference types="vite/client" />

interface Window {
  __initialTheme?: string;
  __toggleSidebar?: () => void;
  __toggleTitleBar?: () => void;
  requestIdleCallback?: (
    callback: (deadline: { didTimeout: boolean; timeRemaining: () => number }) => void,
    options?: { timeout?: number },
  ) => number;
  cancelIdleCallback?: (id: number) => void;
}
