/**
 * Application entry point (React 19 + React Router 7).
 */
import "./utils/polyfills";
import "./styles/tailwind.css";
import "@fortawesome/fontawesome-svg-core/styles.css";
import { config as faConfig } from "@fortawesome/fontawesome-svg-core";
faConfig.autoAddCss = false;

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import { initStorage } from "./services/storageService";
import { createI18nInstance, t, useI18nStore } from "./i18n/loader";
import { registerCriticalIcons } from "./utils/icons-critical";
import { initGlobalFloatingButtonProtection } from "./utils/floatingButtonProtection";

async function bootstrap(): Promise<void> {
  document.documentElement.classList.add("no-transition");
  await Promise.all([initStorage(), registerCriticalIcons(), createI18nInstance()]);

  const container = document.getElementById("root");
  if (!container) throw new Error("Root element not found");
  createRoot(container).render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StrictMode>,
  );

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.documentElement.classList.remove("no-transition");
    });
  });

  // The Tauri window is created hidden (visible: false) to prevent a flash of
  // unstyled content. Show it only after the first render has been laid out.
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(resolve, 50);
      });
    });
  });
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const appWindow = getCurrentWindow();
    await appWindow.show();
  } catch (error) {
    console.warn("[Startup] Failed to show window:", error instanceof Error ? error.message : error);
  }

  document.documentElement.classList.remove("no-transition");

  if (import.meta.env.PROD) {
    void import("./utils/disableInteractions")
      .then(({ disableInteractions }) => disableInteractions())
      .catch(() => {});
  }

  // Background-load the full icon set and window title
  const schedule = (fn: () => void) => {
    if (typeof requestIdleCallback !== "undefined") requestIdleCallback(fn, { timeout: 2500 });
    else setTimeout(fn, 0);
  };
  schedule(
    () => {
      void import("./utils/icons-full").then(({ registerIcons }) => registerIcons());
      initGlobalFloatingButtonProtection();
      import("@tauri-apps/api/window")
        .then(({ getCurrentWindow }) => {
          const win = getCurrentWindow();
          void win.setTitle(t("app.name")).catch(() => {});
          useI18nStore.subscribe(() => {
            void win.setTitle(t("app.name")).catch(() => {});
          });
        })
        .catch(() => {});
    },
  );
}

bootstrap().catch(async (error) => {
  console.error("[Startup] App failed to start:", error);
  // Never leave the hidden startup window stranded if initialization fails.
  const container = document.getElementById("root");
  if (container) {
    container.innerHTML = `<pre style="padding:24px;white-space:pre-wrap;font:13px/1.6 monospace;color:#b91c1c">[Startup] App failed to start:\n${String(error)}</pre>`;
  }
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().show();
  } catch {
    /* browser-only dev: window is already visible */
  }
});
