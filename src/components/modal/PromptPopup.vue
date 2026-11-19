<!-- src/components/PromptPopup.vue -->
<template>
  <transition :css="false" @enter="enterAnimation" @leave="leaveAnimation">
    <div
      v-if="isVisible"
      ref="popupRef"
      class="prompt-popup"
      :class="popupClass"
      :style="popupStyle"
      @mouseenter="pauseAutoClose"
      @mouseleave="resumeAutoClose"
    >
      <div class="popup-content">
        <div v-if="computedIcon" class="popup-icon-container">
          <div class="popup-icon-wrapper" :class="iconClass">
            <font-awesome-icon :icon="computedIcon" class="popup-icon" />
          </div>
        </div>
        <div class="popup-text-container">
          <span class="popup-message">{{ message }}</span>
        </div>
        <button class="close-btn" @click="closePopup" @mouseenter="hoverClose = true" @mouseleave="hoverClose = false">
          <font-awesome-icon :icon="['fas', 'times']" class="close-icon" />
        </button>
      </div>
      <div v-if="props.duration > 0" class="progress-bar-container">
        <div ref="progressRef" class="progress-bar"></div>
      </div>
    </div>
  </transition>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
import { gsap } from "gsap";
import { isReducedMotion } from "@/utils/performance";

const props = defineProps({
  message: { type: String, required: true },
  direction: {
    type: String,
    default: "top",
    validator: (value) =>
      ["top", "bottom", "left", "right", "top-left", "top-right", "bottom-left", "bottom-right"].includes(value),
  },
  icon: { type: Array, default: null }, // e.g., ['fas', 'heart']
  duration: { type: Number, default: 3000 }, // auto-close after ms, 0 for no auto-close
  type: {
    type: String,
    default: "default",
    validator: (value) => ["default", "success", "error", "warning", "info"].includes(value),
  },
  maxWidth: {
    type: String,
    default: "400px",
  },
});

const emit = defineEmits(["close"]);

const isVisible = ref(false);
const popupRef = ref(null);
const progressRef = ref(null);
const progressTimeline = ref(null);
const autoCloseTimeout = ref(null);
const remainingTime = ref(props.duration);
const isPaused = ref(false);
const hoverClose = ref(false);

const popupClass = computed(() => [`popup-${props.direction}`, `popup-${props.type}`]);

// 根据类型自动设置图标
const computedIcon = computed(() => {
  if (props.icon) return props.icon;

  const typeIcons = {
    success: ["fas", "check-circle"],
    error: ["fas", "times-circle"],
    warning: ["fas", "exclamation-triangle"],
    info: ["fas", "info-circle"],
    default: null,
  };

  return typeIcons[props.type] || typeIcons.default;
});

// 图标样式类
const iconClass = computed(() => `icon-${props.type}`);
const popupStyle = computed(() => ({
  maxWidth: props.maxWidth,
}));

onMounted(() => {
  isVisible.value = true;
  if (props.duration > 0) {
    startProgress();
  }
});

onUnmounted(() => {
  if (progressTimeline.value) progressTimeline.value.kill();
  if (autoCloseTimeout.value) clearTimeout(autoCloseTimeout.value);
});

// Calculate starting position based on direction for animation
const getStartPosition = () => {
  const positions = {
    top: { y: "-100%" },
    bottom: { y: "100%" },
    left: { x: "-100%" },
    right: { x: "100%" },
    "top-left": { x: "-50%", y: "-100%" },
    "top-right": { x: "50%", y: "-100%" },
    "bottom-left": { x: "-50%", y: "100%" },
    "bottom-right": { x: "50%", y: "100%" },
  };
  return positions[props.direction] || { y: "-100%" };
};

// GSAP enter animation - elegant and smooth
const enterAnimation = (el, done) => {
  if (isReducedMotion()) {
    gsap.set(el, { opacity: 1, clearProps: "transform,filter" });
    done();
    return;
  }
  const startPos = getStartPosition();
  gsap.fromTo(
    el,
    { opacity: 0, ...startPos, scale: 0.9, rotation: 0, filter: "blur(4px)" },
    {
      opacity: 1,
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
      filter: "blur(0px)",
      duration: 0.4,
      ease: "power3.out",
      onComplete: () => {
        // GSAP 写入的内联 filter 会覆盖 .prompt-popup 样式表的
        // drop-shadow(含各类型徽标投影);结束后清掉内联 filter 让其恢复。
        gsap.set(el, { clearProps: "filter" });
        done();
      },
    },
  );
};

// GSAP leave animation - elegant and smooth
const leaveAnimation = (el, done) => {
  if (isReducedMotion()) {
    gsap.set(el, { opacity: 0 });
    done();
    emit("close");
    return;
  }
  const endPos = getStartPosition();
  gsap.to(el, {
    opacity: 0,
    ...endPos,
    scale: 0.9,
    filter: "blur(4px)",
    duration: 0.25,
    ease: "power2.out",
    onComplete: () => {
      done();
      emit("close");
    },
  });
};

const closePopup = () => {
  isVisible.value = false;
};

const startProgress = () => {
  if (progressRef.value) {
    progressTimeline.value = gsap.fromTo(
      progressRef.value,
      { scaleX: 1, transformOrigin: "left center" },
      {
        scaleX: 0,
        duration: remainingTime.value / 1000,
        ease: "linear",
        onComplete: closePopup,
      },
    );
  }
  // No separate timeout; timeline handles completion
};

const pauseAutoClose = () => {
  if (props.duration > 0 && progressTimeline.value) {
    isPaused.value = true;
    // Pause/resume the running timeline itself: time() is elapsed, not
    // remaining, and rebuilding the tween from a wrong "remaining" value
    // made a hovered popup close early and leak the orphaned timeline.
    progressTimeline.value.pause();
  }
};

const resumeAutoClose = () => {
  if (props.duration > 0 && progressTimeline.value && isPaused.value) {
    isPaused.value = false;
    progressTimeline.value.resume();
  }
};
</script>

<style scoped>
.prompt-popup {
  position: fixed;
  z-index: 10001;
  padding: 16px 24px;
  border-radius: var(--radius-lg);
  box-shadow: 0 8px 16px rgba(0, 0, 0, 0.12);
  background: var(--card-bg, #ffffff);
  color: var(--text, #1c1c1e);
  font-family: -apple-system, BlinkMacSystemFont, "San Francisco", "Helvetica Neue", sans-serif;
  max-width: 400px;
  min-width: 320px;
  text-align: left;
  border: 1px solid var(--border-color, rgba(0, 0, 0, 0.08));
  overflow: hidden;
  position: relative;
}

.popup-content {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 12px;
  position: relative;
  padding-right: 32px;
  z-index: 2;
}

.popup-icon-container {
  flex-shrink: 0;
  position: relative;
}

.popup-icon-wrapper {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-md);
  background: var(--popup-info-icon-bg, var(--color-info));
}

.popup-icon {
  font-size: 18px;
  color: var(--color-white);
}

.popup-text-container {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
}

.popup-message {
  font-size: 16px;
  font-weight: 500;
  line-height: 1.6;
  color: var(--text, #1c1c1e);
  word-wrap: break-word;
  letter-spacing: -0.3px;
}

.close-btn {
  position: absolute;
  top: 8px;
  right: 8px;
  background: rgba(0, 0, 0, 0.04);
  border: none;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--text-secondary, #8e8e93);
  transition: background-color 0.15s ease;
  z-index: 3;
}

.close-btn:hover {
  background: rgba(0, 0, 0, 0.1);
  color: var(--text, #1c1c1e);
}

.close-btn:active {
  transform: scale(0.95);
}

.close-icon {
  font-size: 14px;
}

/* Positioning classes */
.popup-top {
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
}

.popup-bottom {
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
}

.popup-left {
  left: 20px;
  top: 50%;
  transform: translateY(-50%);
}

.popup-right {
  right: 20px;
  top: 50%;
  transform: translateY(-50%);
}

.popup-top-left {
  top: 20px;
  left: 20px;
}

.popup-top-right {
  top: 20px;
  right: 20px;
}

.popup-bottom-left {
  bottom: 20px;
  left: 20px;
}

.popup-bottom-right {
  bottom: 20px;
  right: 20px;
}

/* Progress bar */
.progress-bar-container {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: rgba(0, 0, 0, 0.06);
  overflow: hidden;
}

.progress-bar {
  height: 100%;
  background: var(--text-tertiary);
  transform-origin: left center;
}

/* Dark mode support */
@media (prefers-color-scheme: dark) {
  .progress-bar-container {
    background: rgba(255, 255, 255, 0.06);
  }
}

/* 响应式设计 */
@media (max-width: 768px) {
  .prompt-popup {
    max-width: calc(100vw - 32px);
    min-width: 240px;
    margin: 0 16px;
  }

  .popup-content {
    gap: 10px;
    padding-right: 20px;
  }

  .popup-icon-wrapper {
    width: 28px;
    height: 28px;
  }

  .popup-icon {
    font-size: 14px;
  }

  .popup-message {
    font-size: 13px;
  }
}

/* Type-specific styles：仅通过图标底色与边框区分状态 */
.popup-success {
  border-color: var(--color-success-border);
}

.popup-success .popup-icon-wrapper {
  background: var(--popup-success-icon-bg);
}

.popup-error {
  border-color: var(--color-error-border);
}

.popup-error .popup-icon-wrapper {
  background: var(--popup-error-icon-bg);
}

.popup-warning {
  border-color: var(--color-warning-border);
}

.popup-warning .popup-icon-wrapper {
  background: var(--popup-warning-icon-bg);
}

.popup-info {
  border-color: var(--color-info-border);
}

.popup-info .popup-icon-wrapper {
  background: var(--popup-info-icon-bg);
}
</style>
