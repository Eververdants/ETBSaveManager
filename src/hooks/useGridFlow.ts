import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { CHROME_DURATION_MS } from "@/components/layout/chromeLayout";
import { computeGridFlow, naturalGridWidth, type GridFlowOptions } from "@/utils/ui/gridFlowLayout";
import {
  MOTION_SPRING,
  createTween,
  easeChrome,
  easeInOutCubic,
  retargetTween,
  sampleTweensFrame,
} from "@/utils/ui/motion";
import { advanceSpring, createSpring, isSpringSettled, type SpringValue } from "@/utils/ui/spring";
import { cardExitDurationMs, cardExitVisual } from "@/utils/ui/motion";

export interface GridFlowOptionsInput {
  /** Narrowest column the design allows; it decides how many cards fit per row. */
  minColumnWidth: number;
  /** Column and row gap in px. */
  gap?: number;
  /** Proportional card height ÷ card width (e.g. cover area height ÷ cover width). */
  ratio?: number;
  /** Fixed pixel height below the proportional area (e.g. meta strip and caption inside the card). */
  extraHeight?: number;
}

const DEFAULT_GAP = 16;
const DEFAULT_RATIO = 0.625;
/** Card entry: a plain fade, staggered by order. No scale, no travel. */
const ENTRY_STAGGER_MS = 24;
const ENTRY_STAGGER_STEPS = 12;

/** Puts a tween at rest so a later retarget starts from an exact value. */
function snapTween(tween: ReturnType<typeof createTween>, value: number): void {
  tween.value = value;
  tween.from = value;
  tween.to = value;
  tween.duration = 0;
}

/**
 * Grid flow for the archive list.
 *
 * ── Why the grid stops using CSS columns ────────────────────────────────
 * `repeat(auto-fill, minmax(…))` derives the column count, the cell width and
 * therefore every card's size from the pane's *live* width. While the pane
 * animates, that live width is mid-flight, so the column count flips inside the
 * glide and the cell width walks a non-monotonic path (322 → 248 → 336 → 322 on a
 * 1280px window). Any size treatment that reads the cell is measuring itself
 * against a reference that goes down before it goes up: the card inherits the
 * bounce however it is smoothed afterwards.
 *
 * So the reference is deleted. Cards leave grid flow and are placed by a model
 * whose only input is a card width that this hook owns:
 *
 *   cardWidth(t)  a tween on the chrome's curve and duration
 *   columns(t)    floor((paneWidth(t) + gap) / (cardWidth(t) + gap))
 *   x(i, t)       (paneWidth − rowWidth) / 2 + col(i) · (cardWidth + gap)
 *   y(i, t)       row(i) · (cardWidth · ratio + gap)
 *
 * A column flip can only move cards; it can never resize them, and the gap is
 * always exactly `gap`.
 *
 * ── One curve, no layers of motion ──────────────────────────────────────
 * Everything that moves during a sidebar glide — the pane margin, the card width,
 * and any card travelling to a new slot — runs on the *same* duration and the
 * same easing. That is the whole animation: the grid re-flows as one sheet. There
 * is deliberately nothing else — no cover trail, no entry scale, no overshoot.
 * Putting a second rhythm on top of a layout change is what makes a grid feel
 * busy instead of calm.
 *
 * ── Cost ────────────────────────────────────────────────────────────────
 * Card width is written for real on every frame rather than composited with a
 * scale. A scale would keep the frame smooth but leave the cover art resampled
 * from the old bitmap and the type stretched, and the frame has to be re-sized
 * once at rest anyway — that final swap is a visible snap at the exact moment the
 * motion ends. Reflow stays local: `.archive-card` carries `contain: layout`, and
 * every card is an absolutely positioned child with a width of its own, so
 * resizing one can never invalidate the row or the pane.
 */
export function useGridFlow(
  containerRef: RefObject<HTMLDivElement | null>,
  deps: readonly unknown[],
  options: GridFlowOptionsInput,
): void {
  const optionsRef = useRef(options);
  const syncRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    let dispose: (() => void) | null = null;
    let cancelled = false;

    function start(container: HTMLDivElement): () => void {
      const host: HTMLDivElement = container;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const pane = host.closest("main");

      interface Slot {
        el: HTMLElement;
        /** Distance still owed to reach the destination slot; tweened to 0 on the chrome's curve. */
        slideX: ReturnType<typeof createTween>;
        slideY: ReturnType<typeof createTween>;
        opacity: SpringValue;
        /** Dismissal amount: 0 at rest, tweened to 1 while data-card-exiting is set. */
        exitProgress: ReturnType<typeof createTween>;
        exiting: boolean;
        /** Active destination slot, or the frozen visual anchor while exiting. */
        targetX: number;
        targetY: number;
        lastWidth: string;
        lastHeight: string;
        readyAt: number;
        placed: boolean;
        lastTransform: string;
        lastOpacity: string;
        lastZIndex: string;
      }

      const slots = new Map<string, Slot>();
      let entries: Array<[string, HTMLElement]> = [];

      /** The single driver of a glide: card width, on the chrome's curve. */
      const widthTween = createTween(0, easeChrome);
      const heightTween = createTween(0, easeChrome);
      let heightReady = false;

      let ready = false;
      let raf = 0;
      let lastTime = 0;
      let moving = false;
      let writtenHeight = -1;

      const resolveOptions = (): GridFlowOptions => ({
        minColumnWidth: Math.max(1, optionsRef.current.minColumnWidth),
        gap: Math.max(0, optionsRef.current.gap ?? DEFAULT_GAP),
        ratio: Math.max(0.1, optionsRef.current.ratio ?? DEFAULT_RATIO),
        extraHeight: Math.max(0, optionsRef.current.extraHeight ?? 0),
      });

      /**
       * Pane width the shell is heading to. React writes `marginLeft` inline, so the
       * inline value is the destination while the computed one is in flight; their
       * difference is exactly how much width the pane still owes. That makes the
       * destination available on the first frame of the glide instead of the last.
       */
      const paneDestination = (): number => {
        const width = host.clientWidth;
        if (!pane) return width;
        const inline = Number.parseFloat(pane.style.marginLeft);
        if (!Number.isFinite(inline)) return width;
        const current = Number.parseFloat(getComputedStyle(pane).marginLeft);
        if (!Number.isFinite(current)) return width;
        return width + (current - inline);
      };

      const refreshEntries = () => {
        entries = Array.from(host.querySelectorAll<HTMLElement>("[data-card-slot]")).map((el) => [
          el.dataset.cardSlot ?? "",
          el,
        ]);
      };

      const kick = () => {
        if (!raf) raf = window.requestAnimationFrame(apply);
      };

      function apply(now: number): void {
        raf = 0;
        const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 1 / 60;
        lastTime = now;

        const width = host.clientWidth;
        const options = resolveOptions();
        const rest = naturalGridWidth(width, options);

        // 1. Destination geometry, resolved before any value is written.
        //
        // The cards are placed from the *destination* layout, never from a layout
        // re-derived out of the live pane width. That is the whole difference between
        // one motion and two. A live layout cannot flip its column count until the pane
        // has all but finished growing, so the width would complete its glide first and
        // the cards would only then start travelling sideways — width first, slide
        // after, which is exactly what the eye reads as "it shrinks, then it moves
        // left". Aiming every card at its final slot from the very first frame makes
        // both halves start together and end together: the width is the only thing left
        // that has to interpolate, and the slots are already where they belong.
        const destination = paneDestination();
        moving = Math.abs(destination - width) > 0.5;
        const targetWidth = naturalGridWidth(destination, options).cardWidth;
        // Cards flagged as exiting leave the layout's slot count immediately, so
        // siblings close ranks on the very same frame while the departing card
        // dissolves over its frozen anchor. Unmounting it later changes neither
        // activeCount nor active DOM order — hence zero snap on removal.
        let activeCount = 0;
        for (const [, el] of entries) {
          if (el.dataset.cardExiting !== "true") activeCount += 1;
        }
        const target = computeGridFlow(destination, targetWidth, activeCount, options);

        if (!ready) {
          // First geometry: land on it. There is nothing to animate from.
          widthTween.value = rest.cardWidth;
          widthTween.from = rest.cardWidth;
          widthTween.to = rest.cardWidth;
          widthTween.duration = 0;
          ready = true;
        } else if (Math.abs(widthTween.to - targetWidth) > 1.5) {
          // One rule for every way the resting width can change — a sidebar glide, a
          // density switch, a window resize — instead of special-casing the sidebar.
          // A density switch used to fall through to the snap below and the grid
          // recolumned in a single frame, which is what "switching to compact feels
          // wrong" was. Re-targeting from the current value means a reversal or a
          // changing destination restarts from where the eye already is.
          retargetTween(widthTween, targetWidth, now, CHROME_DURATION_MS);
        } else if (widthTween.duration <= 0 && Math.abs(widthTween.value - targetWidth) > 0.01) {
          // Only ever snapped once nothing is in flight. `moving` goes false on the
          // frame the pane's margin arrives, which can be a frame or two before the
          // tween does; snapping there would hand the eye a 1–3px jump exactly at the
          // end of the glide, which is what "it still snaps" looks like.
          widthTween.value = targetWidth;
          widthTween.from = targetWidth;
          widthTween.to = targetWidth;
        }

        sampleTweensFrame([widthTween, heightTween], now);

        const visualWidth = Math.max(1, widthTween.value);
        const cardHeight = visualWidth * options.ratio + (options.extraHeight ?? 0);

        // 2. Place every card.
        const seen = new Set<string>();
        let maxBottom = 0;
        let activeIndex = 0;
        for (const [key, el] of entries) {
          if (seen.has(key)) continue;
          seen.add(key);

          let slot = slots.get(key);
          if (!slot) {
            slot = {
              el,
              slideX: createTween(0, easeChrome),
              slideY: createTween(0, easeChrome),
              opacity: createSpring(0, MOTION_SPRING.fade),
              exitProgress: createTween(0, easeInOutCubic),
              exiting: false,
              targetX: 0,
              targetY: 0,
              lastWidth: "",
              lastHeight: "",
              readyAt: 0,
              placed: false,
              lastTransform: "",
              lastOpacity: "",
              lastZIndex: "",
            };
            el.style.transformOrigin = "center center";
            slots.set(key, slot);
          }

          const isExiting = el.dataset.cardExiting === "true";
          const placed = isExiting ? null : target.slots[activeIndex];
          const targetX = placed ? placed.x : slot.targetX;
          const targetY = placed ? placed.y : slot.targetY;

          if (!slot.placed) {
            snapTween(slot.slideX, 0);
            snapTween(slot.slideY, 0);
            slot.targetX = targetX;
            slot.targetY = targetY;
            slot.exiting = isExiting;
            if (isExiting) snapTween(slot.exitProgress, 1);
            slot.opacity.value = reduced ? 1 : 0;
            slot.opacity.target = 1;
            slot.opacity.velocity = 0;
            slot.readyAt = now + Math.min(activeIndex, ENTRY_STAGGER_STEPS) * ENTRY_STAGGER_MS;
            slot.placed = true;
          } else if (isExiting !== slot.exiting) {
            slot.exiting = isExiting;
            if (isExiting) {
              // Freeze at the current visual position (including any in-flight
              // slide offset) and dismiss from there — never snap to a slot.
              const visX = slot.targetX + slot.slideX.value;
              const visY = slot.targetY + slot.slideY.value;
              snapTween(slot.slideX, 0);
              snapTween(slot.slideY, 0);
              slot.targetX = visX;
              slot.targetY = visY;
              const exitMs = cardExitDurationMs();
              if (exitMs > 0) retargetTween(slot.exitProgress, 1, now, exitMs);
              else snapTween(slot.exitProgress, 1);
            } else if (placed) {
              // Reversal (e.g. failed delete): unwind exit offset and return
              // offset on one curve from the exact visual position on screen.
              const offsetY = cardExitVisual(slot.exitProgress.value).offsetY;
              const visX = slot.targetX + slot.slideX.value;
              const visY = slot.targetY + slot.slideY.value + offsetY;
              slot.targetX = placed.x;
              slot.targetY = placed.y;
              slot.slideX.value = visX - placed.x;
              slot.slideY.value = visY - (placed.y + offsetY);
              retargetTween(slot.slideX, 0, now, CHROME_DURATION_MS);
              retargetTween(slot.slideY, 0, now, CHROME_DURATION_MS);
              retargetTween(slot.exitProgress, 0, now, CHROME_DURATION_MS);
            }
          } else if (!isExiting && (Math.abs(targetX - slot.targetX) > 2 || Math.abs(targetY - slot.targetY) > 2)) {
            // The destination itself moved — a column flip, a density switch, a resize.
            // Hold the card where the eye already sees it and let the offset decay on
            // the chrome's curve. Because the destination comes from the pane's
            // resting width, this fires on the same frame the width change starts, so
            // the two never take turns.
            slot.slideX.value += slot.targetX - targetX;
            slot.slideY.value += slot.targetY - targetY;
            retargetTween(slot.slideX, 0, now, CHROME_DURATION_MS);
            retargetTween(slot.slideY, 0, now, CHROME_DURATION_MS);
            slot.targetX = targetX;
            slot.targetY = targetY;
          }

          sampleTweensFrame([slot.slideX, slot.slideY, slot.exitProgress], now);
          if (now >= slot.readyAt) advanceSpring(slot.opacity, dt);
          else slot.opacity.value = reduced ? 1 : 0;

          const exitVisual = cardExitVisual(slot.exitProgress.value);

          // The frame is resized for real on every frame rather than composited with a
          // scale. A scale keeps the frame smooth but leaves the artwork and the type
          // resampled from the old bitmap, and the frame has to be re-sized once at
          // rest anyway — that final swap is a visible snap at the exact moment the
          // motion ends. Writing the width keeps the cover art continuously sampled
          // and makes the end of the glide indistinguishable from the middle of it.
          // Reflow stays local because `.archive-card` is `contain: layout`.
          const widthCss = `${visualWidth.toFixed(2)}px`;
          if (slot.lastWidth !== widthCss) {
            el.style.width = widthCss;
            slot.lastWidth = widthCss;
          }
          const slotHeightCss = `${cardHeight.toFixed(2)}px`;
          if (slot.lastHeight !== slotHeightCss) {
            el.style.height = slotHeightCss;
            slot.lastHeight = slotHeightCss;
          }

          const x = targetX + slot.slideX.value;
          const y = targetY + slot.slideY.value + exitVisual.offsetY;
          if (!isExiting) {
            maxBottom = Math.max(maxBottom, y + cardHeight);
            activeIndex += 1;
          }

          const transform =
            exitVisual.scale < 0.9995
              ? `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${exitVisual.scale.toFixed(4)})`
              : `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
          if (slot.lastTransform !== transform) {
            el.style.transform = transform;
            slot.lastTransform = transform;
          }

          const opacity = Math.max(0, Math.min(1, slot.opacity.value * exitVisual.opacity));
          const opacityCss = opacity < 0.999 ? opacity.toFixed(3) : "";
          if (slot.lastOpacity !== opacityCss) {
            el.style.opacity = opacityCss;
            slot.lastOpacity = opacityCss;
          }

          const zIndex = isExiting ? "2" : "";
          if (slot.lastZIndex !== zIndex) {
            el.style.zIndex = zIndex;
            slot.lastZIndex = zIndex;
          }
        }

        for (const key of Array.from(slots.keys())) {
          if (!seen.has(key)) slots.delete(key);
        }

        // 3. Container height follows the active cards' visual bottom on the same
        //    chrome curve, so removing a bottom-row card never snaps the page height.
        if (activeCount > 0) {
          const height = Math.max(1, maxBottom);
          if (!heightReady) {
            snapTween(heightTween, height);
            heightReady = true;
          } else if (Math.abs(heightTween.to - height) > 0.5) {
            retargetTween(heightTween, height, now, CHROME_DURATION_MS);
          }
          sampleTweensFrame([heightTween], now);
          const heightCss = `${heightTween.value.toFixed(2)}px`;
          if (host.style.height !== heightCss) host.style.height = heightCss;
          writtenHeight = heightTween.value;
        } else if (writtenHeight !== -1) {
          heightReady = false;
          snapTween(heightTween, 0);
          host.style.height = "";
          writtenHeight = -1;
        }

        const busy =
          moving ||
          widthTween.duration > 0 ||
          heightTween.duration > 0 ||
          Array.from(slots.values()).some(
            (slot) =>
              slot.slideX.duration > 0 ||
              slot.slideY.duration > 0 ||
              slot.exitProgress.duration > 0 ||
              !isSpringSettled(slot.opacity, 0.0005),
          );

        if (busy) kick();
        else lastTime = 0;
      }

      refreshEntries();
      // First pass runs before paint, so cards are never painted at their unwrapped
      // size for a frame.
      apply(performance.now());

      const observer = new ResizeObserver(() => kick());
      observer.observe(host);

      const mutations = new MutationObserver(() => {
        refreshEntries();
        kick();
      });
      mutations.observe(host, { childList: true, subtree: true });

      syncRef.current = kick;

      return () => {
        observer.disconnect();
        mutations.disconnect();
        if (raf) cancelAnimationFrame(raf);
        syncRef.current = null;
        for (const slot of slots.values()) {
          slot.el.style.transform = "";
          slot.el.style.transformOrigin = "";
          slot.el.style.width = "";
          slot.el.style.height = "";
          slot.el.style.opacity = "";
          slot.el.style.zIndex = "";
        }
        slots.clear();
        host.style.height = "";
      };
    }

    /**
     * The container is rendered by the page, not by this hook, and it is not always
     * there on the first commit: the route may still be mounting, or the page may be
     * showing a skeleton or an empty state. Waiting for it is what makes the grid
     * work on first paint instead of only after navigating away and back. A cheap
     * 250ms interval replaces the per-frame rAF loop this used to be.
     */
    function boot(): void {
      if (cancelled) return;
      const container = containerRef.current;
      if (!container) return;
      dispose = start(container);
      window.clearInterval(bootTimer);
    }

    const bootTimer = window.setInterval(boot, 250);
    boot();

    return () => {
      cancelled = true;
      window.clearInterval(bootTimer);
      dispose?.();
    };
    // The observers own DOM change detection; animation-relevant React state is
    // forwarded through the dependency list instead of rebuilding them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Options / data changes (density, filters) keep the same cards but change the
  // layout model, so nudge the loop without rebuilding the observers.
  useLayoutEffect(() => {
    optionsRef.current = options;
    syncRef.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
