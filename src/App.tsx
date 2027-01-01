import { lazy, Suspense, useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/appStore";
import { useThemeStore } from "@/styles/themeStore";
import scheduler from "@/services/resourceScheduler";
import TitleBar from "@/components/layout/TitleBar";
import Sidebar from "@/components/layout/Sidebar";
import { CONTENT_WELL, SIDEBAR_LAYOUT, TITLEBAR_HEIGHT } from "@/components/layout/chromeLayout";
import PerformanceMonitor from "@/components/system/PerformanceMonitor";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import NotificationPopup from "@/components/ui/NotificationPopup";
import PromptPopup from "@/components/modal/PromptPopup";
import { disposeDownloadEvents, initDownloadEvents } from "@/stores/downloadStore";
import Home from "@/views/Home";

const About = lazy(() => import("@/views/About"));
const Settings = lazy(() => import("@/views/Settings"));
const Mods = lazy(() => import("@/views/Mods"));
const ModDetail = lazy(() => import("@/views/ModDetail"));
const ModDownload = lazy(() => import("@/views/ModDownload"));
const Trash = lazy(() => import("@/views/Trash"));
const SelectCreateMode = lazy(() => import("@/views/SelectCreateMode"));
const EditArchive = lazy(() => import("@/views/EditArchive"));

const ROUTE_OPERATION_MAP: Record<string, "previewing" | "editing" | "rendering" | "searching"> = {
  "/": "previewing",
  "/create-archive": "editing",
  "/quick-create-archive": "editing",
  "/select-create-mode": "editing",
  "/settings": "rendering",
  "/mods": "rendering",
  "/trash": "previewing",
  "/about": "rendering",
};

/** Dynamic segments (/mods/:id, /mods/:id/download, /edit-archive/:id) share
 *  their parent route's operation profile. */
function resolveRouteOperation(pathname: string): "previewing" | "editing" | "rendering" | "searching" | undefined {
  if (pathname.startsWith("/edit-archive")) return "editing";
  if (pathname.startsWith("/mods")) return "rendering";
  return ROUTE_OPERATION_MAP[pathname];
}

function LoadingFallback() {
  return (
    <div className="flex h-full items-center justify-center py-20">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-primary" />
    </div>
  );
}

export default function App() {
  const location = useLocation();
  const titleBarVisible = useAppStore((s) => s.titleBarVisible);
  const sidebarVisible = useAppStore((s) => s.sidebarVisible);
  const sidebarPinned = useAppStore((s) => s.sidebarPinned);
  const developerModeEnabled = useAppStore((s) => s.developerModeEnabled);
  const performanceMonitorEnabled = useAppStore((s) => s.performanceMonitorEnabled);
  const mainRef = useRef<HTMLElement>(null);

  // Init theme + scheduler
  useEffect(() => {
    const timer = setTimeout(() => {
      void useThemeStore.getState().init();
    }, 0);
    scheduler.start();
    return () => {
      clearTimeout(timer);
      scheduler.stop();
    };
  }, []);

  // Expose dev helpers
  useEffect(() => {
    if (!developerModeEnabled) {
      Reflect.deleteProperty(window, "__toggleSidebar");
      Reflect.deleteProperty(window, "__toggleTitleBar");
      return;
    }
    window.__toggleSidebar = () => useAppStore.getState().toggleSidebar();
    window.__toggleTitleBar = () => useAppStore.getState().toggleTitleBar();
    return () => {
      Reflect.deleteProperty(window, "__toggleSidebar");
      Reflect.deleteProperty(window, "__toggleTitleBar");
    };
  }, [developerModeEnabled]);

  // Route operation + scroll reset
  useEffect(() => {
    const op = resolveRouteOperation(location.pathname);
    if (op) scheduler.beginOperation(op);
    if (mainRef.current) mainRef.current.scrollTop = 0;
    return () => {
      if (op) scheduler.endOperation(op);
    };
  }, [location.pathname]);

  // Downloads keep running while the user navigates; stop state lives in the store.
  useEffect(() => {
    let alive = true;
    let stop: (() => void) | undefined;
    void initDownloadEvents().then((unlisten) => {
      if (alive) stop = unlisten;
      else unlisten();
    });
    return () => {
      alive = false;
      disposeDownloadEvents(stop);
    };
  }, []);

  // One global search palette on every route; list filtering lives in Home's floating dock.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if ((mod && (key === "k" || key === "f")) || e.key === "F3") {
        e.preventDefault();
        e.stopPropagation();
        window.dispatchEvent(new CustomEvent("open-global-search", { detail: { mode: "toggle" } }));
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);

  // Sidebar and toolbar move as one unified chrome; only expansion reflows content.
  const marginLeft = sidebarVisible ? (sidebarPinned ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed) : 0;
  // Where the two chrome surfaces meet, the content pane takes a rounded corner
  // so the rail and the toolbar read as one shell instead of two slabs meeting
  // at a 90° notch. The root paints the chrome tone underneath to fill it.
  const chromeSeam = sidebarVisible && titleBarVisible;

  return (
    <div
      className="h-screen bg-sidebar-surface text-fg"
      // Chrome width as a CSS variable so children (e.g. Home's scroll fade) can
      // follow the sidebar transition without subscribing to the store and
      // re-rendering their whole subtree on every toggle.
      style={{ "--sidebar-offset": `${marginLeft}px` } as CSSProperties}
    >
      {titleBarVisible && <TitleBar />}
      {developerModeEnabled && performanceMonitorEnabled && <PerformanceMonitor />}
      <div className="flex h-full overflow-hidden">
        {sidebarVisible && <Sidebar />}
        <main
          ref={mainRef}
          className={cn(
            // The pane glides to its new width — a hard jump here is exactly the
            // "突变" this layout must never show. The archive grid no longer reads
            // this width as its layout input: useGridFlow places cards from a card
            // width that tweens on the same curve and duration, so the grid changes
            // shape *with* the pane rather than being re-measured by it. Keep the
            // duration and easing in sync with CHROME_DURATION_MS / CHROME_EASING.
            "main-content relative h-screen flex-1 overflow-y-auto bg-canvas transition-[margin] duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)]",
            sidebarVisible && "border-l border-line",
            titleBarVisible && "border-t border-line",
          )}
          style={{
            marginTop: titleBarVisible ? TITLEBAR_HEIGHT : 0,
            marginLeft,
            height: titleBarVisible ? `calc(100vh - ${TITLEBAR_HEIGHT}px)` : "100vh",
            // Concentric with the first archive card's corner — see CONTENT_WELL.
            borderTopLeftRadius: chromeSeam ? CONTENT_WELL.radius : 0,
          }}
        >
          <ErrorBoundary key={location.pathname}>
            <Suspense fallback={<LoadingFallback />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/about" element={<About />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/mods" element={<Mods />} />
                <Route path="/mods/:modId/download" element={<ModDownload />} />
                <Route path="/mods/:modId" element={<ModDetail />} />
                <Route path="/trash" element={<Trash />} />
                <Route path="/select-create-mode" element={<SelectCreateMode />} />
                <Route path="/create-archive" element={<Navigate to="/select-create-mode?mode=single" replace />} />
                <Route
                  path="/quick-create-archive"
                  element={<Navigate to="/select-create-mode?mode=batch" replace />}
                />
                <Route path="/edit-archive/:archiveData?" element={<EditArchive />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <NotificationPopup />
      <PromptPopup />
    </div>
  );
}
