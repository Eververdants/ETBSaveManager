import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAppStore } from "@/stores/appStore";
import { useThemeStore } from "@/styles/themeStore";
import scheduler from "@/services/resourceScheduler";
import TitleBar from "@/components/layout/TitleBar";
import Sidebar from "@/components/layout/Sidebar";
import { SIDEBAR_LAYOUT, TITLEBAR_HEIGHT } from "@/components/layout/chromeLayout";
import FloatingActionButton from "@/components/feature/FloatingActionButton";
import GlobalSearchPanel from "@/components/feature/GlobalSearchPanel";
import PerformanceMonitor from "@/components/system/PerformanceMonitor";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import NotificationPopup from "@/components/ui/NotificationPopup";
import PromptPopup from "@/components/modal/PromptPopup";
import Home from "@/views/Home";

const About = lazy(() => import("@/views/About"));
const Settings = lazy(() => import("@/views/Settings"));
const Mods = lazy(() => import("@/views/Mods"));
const Trash = lazy(() => import("@/views/Trash"));
const SelectCreateMode = lazy(() => import("@/views/SelectCreateMode"));
const CreateArchive = lazy(() => import("@/views/CreateArchive"));
const QuickCreateArchive = lazy(() => import("@/views/QuickCreateArchive"));
const EditArchive = lazy(() => import("@/views/EditArchive"));

const ROUTE_OPERATION_MAP: Record<string, "previewing" | "editing" | "rendering" | "searching"> = {
  "/": "previewing",
  "/create-archive": "editing",
  "/quick-create-archive": "editing",
  "/select-create-mode": "previewing",
  "/settings": "rendering",
  "/mods": "rendering",
  "/trash": "previewing",
  "/about": "rendering",
};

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
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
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
    if (!developerModeEnabled) return;
    window.__toggleSidebar = () => useAppStore.getState().toggleSidebar();
    window.__toggleTitleBar = () => useAppStore.getState().toggleTitleBar();
  }, [developerModeEnabled]);

  // Route operation + scroll reset
  useEffect(() => {
    const op = ROUTE_OPERATION_MAP[location.pathname];
    if (op) scheduler.beginOperation(op);
    if (mainRef.current) mainRef.current.scrollTop = 0;
    setShowGlobalSearch(false);
  }, [location.pathname]);

  // Global shortcuts: Ctrl+F / Ctrl+Shift+F / F3
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const isHome = location.pathname === "/";
      if (mod && key === "f") {
        e.preventDefault();
        e.stopPropagation();
        if (isHome) {
          window.dispatchEvent(
            new CustomEvent("open-archive-search", {
              detail: { source: "shortcut", mode: e.shiftKey ? "open" : "toggle" },
            }),
          );
        } else {
          setShowGlobalSearch(true);
        }
      } else if (e.key === "F3") {
        e.preventDefault();
        if (isHome) {
          window.dispatchEvent(
            new CustomEvent("open-archive-search", { detail: { source: "shortcut", mode: "toggle" } }),
          );
        } else {
          setShowGlobalSearch((v) => !v);
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [location.pathname]);

  const closeGlobalSearch = useCallback(() => setShowGlobalSearch(false), []);

  // Sidebar quick-search on non-Home routes opens the global archive panel.
  useEffect(() => {
    const openGlobalSearch = () => setShowGlobalSearch(true);
    window.addEventListener("open-global-search", openGlobalSearch);
    return () => window.removeEventListener("open-global-search", openGlobalSearch);
  }, []);

  // Sidebar and toolbar move as one unified chrome; only expansion reflows content.
  const marginLeft = sidebarVisible ? (sidebarPinned ? SIDEBAR_LAYOUT.expanded : SIDEBAR_LAYOUT.collapsed) : 0;

  return (
    <div className="h-screen bg-canvas text-fg">
      {titleBarVisible && <TitleBar />}
      {developerModeEnabled && performanceMonitorEnabled && <PerformanceMonitor />}
      <GlobalSearchPanel open={showGlobalSearch} onClose={closeGlobalSearch} />
      <div className="flex h-full overflow-hidden">
        {sidebarVisible && <Sidebar />}
        <main
          ref={mainRef}
          className="main-content relative h-screen flex-1 overflow-y-auto transition-[margin] duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)]"
          style={{
            marginTop: titleBarVisible ? TITLEBAR_HEIGHT : 0,
            marginLeft,
            height: titleBarVisible ? `calc(100vh - ${TITLEBAR_HEIGHT}px)` : "100vh",
          }}
        >
          <ErrorBoundary key={location.pathname}>
            <Suspense fallback={<LoadingFallback />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/about" element={<About />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/mods" element={<Mods />} />
                <Route path="/trash" element={<Trash />} />
                <Route path="/select-create-mode" element={<SelectCreateMode />} />
                <Route path="/create-archive" element={<CreateArchive />} />
                <Route path="/quick-create-archive" element={<QuickCreateArchive />} />
                <Route path="/edit-archive/:archiveData?" element={<EditArchive />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <FloatingActionButton />
      <NotificationPopup />
      <PromptPopup />
    </div>
  );
}
