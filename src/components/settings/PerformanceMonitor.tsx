import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/loader";

/** Lightweight developer performance overlay (FPS + memory). */
export default function PerformanceMonitor() {
  const { t } = useI18n();
  const [fps, setFps] = useState(0);
  const [memory, setMemory] = useState<number | null>(null);

  useEffect(() => {
    let raf = 0;
    let frames = 0;
    let last = performance.now();
    const loop = (now: number) => {
      frames++;
      if (now - last >= 500) {
        const value = Math.round((frames * 1000) / (now - last));
        setFps(value);
        window.dispatchEvent(new CustomEvent("scheduler-fps", { detail: value }));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const memTimer = setInterval(() => {
      const perf = performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } };
      if (perf.memory) {
        const used = perf.memory.usedJSHeapSize / 1048576;
        setMemory(Math.round(used));
        window.dispatchEvent(new CustomEvent("scheduler-memory", { detail: { usedMB: used } }));
      }
    }, 1000);

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(memTimer);
    };
  }, []);

  return (
    <div className="fixed top-12 right-4 z-[950] w-[220px] rounded-surface border border-ok/40 bg-black/70 px-4 py-2.5 font-mono text-[11px] text-white/80 backdrop-blur-md transition-opacity hover:opacity-30">
      <div className="mb-1 flex items-center justify-between font-sans text-[11px] font-semibold">
        <span>{t("performanceMonitor.title", "Performance")}</span>
        <span className={fps >= 50 ? "text-green-400" : fps >= 30 ? "text-yellow-400" : "text-red-400"}>{fps} FPS</span>
      </div>
      {memory !== null && <div className="text-white/60">Heap: {memory} MB</div>}
    </div>
  );
}
