// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import scheduler from "../resourceScheduler";

/**
 * Smoke tests for the event-driven resource scheduler rewrite.
 *
 * The scheduler used to run a requestAnimationFrame loop at display refresh
 * rate 24/7 (a JS callback + several object allocations every frame). It is
 * now fully event-driven: profile applies happen on operation transitions,
 * the render-quality guard runs on the 1s FPS feed cadence, and background
 * tasks are drained by a 120ms pump that only exists while work is queued.
 * These tests pin that behavior so the per-frame loop cannot silently
 * return, and so overload detection keeps working in production builds
 * (where the dev-only PerformanceMonitor overlay never mounts).
 */
describe("resourceScheduler (event-driven rewrite)", () => {
  beforeEach(() => {
    delete document.documentElement.dataset.performanceMode;
    scheduler.start();
  });

  afterEach(() => {
    scheduler.stop();
    vi.restoreAllMocks();
  });

  it("start() applies the initial idle profile immediately", () => {
    expect(document.documentElement.dataset.schedulerAnimation).toBe("low");
    expect(document.documentElement.dataset.schedulerPriority).toBe("normal");
    expect(document.documentElement.dataset.schedulerVirtualization).toBe("reduced");
  });

  it("beginOperation/endOperation switch profiles on transitions", () => {
    scheduler.beginOperation("searching");
    expect(document.documentElement.dataset.schedulerAnimation).toBe("medium");
    // "searching" is renderPriority → blanket performance-mode kill is lifted
    expect(document.documentElement.dataset.performanceMode).toBe("auto");

    scheduler.endOperation("searching");
    expect(document.documentElement.dataset.schedulerPriority).toBe("normal");
  });

  it("render-quality guard restores 'auto' on the FPS feed after external writes", () => {
    scheduler.beginOperation("searching");
    // Simulate usePerformanceMonitor.applyDisplayEffects re-writing the
    // blanket kill (it does this on mode watches). The old per-frame loop
    // fixed this within one frame; the event-driven version must fix it at
    // the next feedFps call.
    document.documentElement.dataset.performanceMode = "low";
    scheduler.feedFps(58);
    expect(document.documentElement.dataset.performanceMode).toBe("auto");
    scheduler.endOperation("searching");
  });

  it("sustained low FPS triggers overload and recovery", () => {
    scheduler.beginOperation("previewing");
    for (let i = 0; i < 12; i++) scheduler.feedFps(15);
    expect(scheduler.isOverloaded).toBe(true);
    // Overload forces animation quality down regardless of operation profile
    expect(scheduler.getAnimationQuality()).toBe("low");

    for (let i = 0; i < 12; i++) scheduler.feedFps(60);
    expect(scheduler.isOverloaded).toBe(false);
    scheduler.endOperation("previewing");
  });

  it("background task pump drains the queue without a per-frame loop", async () => {
    const fn = vi.fn();
    scheduler.scheduleTask({
      id: "smoke-task",
      label: "smoke",
      priority: "low",
      timeBudget: 4,
      persistent: false,
      fn,
    });

    expect(scheduler.state.pendingTasks).toBe(1);

    // Pump arms at 120ms; PriorityTaskQueue executes the task inside its own
    // one-shot rAF. 500ms is comfortably enough for both hops with real timers.
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(fn).toHaveBeenCalledTimes(1);
    expect(scheduler.state.pendingTasks).toBe(0);
  });
});
