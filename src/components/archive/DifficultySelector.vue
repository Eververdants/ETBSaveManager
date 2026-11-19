<template>
  <div class="settings-section">
    <h3 class="section-title">{{ title }}</h3>
    <div class="difficulty-row" :class="{ 'difficulty-row--merged': FEATURES.MERGE_DIFFICULTY }">
      <div class="settings-card">
        <label class="card-label">{{ difficultyLabel }}</label>
        <div class="diff-grid">
          <div
            v-for="d in difficultyLevels"
            :key="d.value"
            class="diff-option"
            :class="{ selected: archiveDifficulty === d.value }"
            @click="$emit('update:archiveDifficulty', d.value)"
          >
            <span class="diff-text">{{ getDifficultyText(d.value) }}</span>
          </div>
        </div>
      </div>
      <div v-if="!FEATURES.MERGE_DIFFICULTY" class="settings-card">
        <label class="card-label">{{ actualDifficultyLabel }}</label>
        <div class="diff-grid">
          <div
            v-for="d in difficultyLevels"
            :key="`actual-${d.value}`"
            class="diff-option"
            :class="{ selected: actualDifficulty === d.value }"
            @click="$emit('update:actualDifficulty', d.value)"
          >
            <span class="diff-text">{{ getDifficultyText(d.value) }}</span>
          </div>
        </div>
      </div>
    </div>
    <!-- 难度提示：NSU 模组已安装并启用时隐藏；探测完成前也不显示 -->
    <div v-if="FEATURES.MERGE_DIFFICULTY && nsuProbed && !nsuActive" class="difficulty-hint">
      <span>{{ mergeHint }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { FEATURES } from "@/config/features";
import { useNsuStatus } from "@/composables/useNsuStatus";

const props = defineProps({
  title: { type: String, default: "" },
  // i18n namespace of the host page: "editArchive" | "createArchive"
  i18nPrefix: { type: String, required: true },
  archiveDifficulty: { type: String, default: "normal" },
  actualDifficulty: { type: String, default: "normal" },
  difficultyLevels: {
    type: Array,
    default: () => [
      { value: "easy", label: "easy" },
      { value: "normal", label: "normal" },
      { value: "hard", label: "hard" },
      { value: "nightmare", label: "nightmare" },
    ],
  },
});

defineEmits(["update:archiveDifficulty", "update:actualDifficulty"]);

const { t, te } = useI18n({ useScope: "global" });

const difficultyLabel = computed(() => t(`${props.i18nPrefix}.difficulty`));
const actualDifficultyLabel = computed(() => t(`${props.i18nPrefix}.actualDifficulty`));
const mergeHint = computed(() => t(`${props.i18nPrefix}.difficultyMergeHint`));

const getDifficultyText = (difficultyKey) => {
  const translationKey = `${props.i18nPrefix}.difficultyLevels.${difficultyKey}`;
  return te(translationKey) ? t(translationKey) : difficultyKey;
};

// NSU 模组状态：未安装并启用时，难度修改无法被游戏识别。
// 组件随宿主页面/步骤挂载时探测一次。
const { nsuActive, nsuProbed, refreshNsuStatus } = useNsuStatus();

onMounted(() => {
  refreshNsuStatus();
});
</script>

<style scoped>
/* ── 区域分组 ── */
.settings-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.section-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0;
}

/* ── 设置卡片 ── */
.settings-card {
  background: var(--bg-secondary);
  border-radius: var(--radius-lg);
  padding: 16px;
  border: 1px solid var(--border-color);
}

/* 卡片标签 */
.card-label {
  display: block;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-secondary);
  margin-bottom: 8px;
}

/* ── 难度双列布局 ── */
.difficulty-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

/* When difficulty merge is active, use single column for full-width selector */
.difficulty-row--merged {
  grid-template-columns: 1fr;
  max-width: 500px;
}

/* Merge difficulty hint */
.difficulty-hint {
  padding: 8px 12px;
  background: var(--color-warning-bg);
  border: 1px solid var(--color-warning-border);
  border-radius: var(--radius-md);
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.5;
  max-width: 500px;
}

/* ── 难度网格 4 列 ── */
.diff-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

/* ── 难度选项 ── */
.diff-option {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px 8px;
  border-radius: var(--radius-md);
  background: var(--bg-tertiary);
  border: 1px solid transparent;
  cursor: pointer;
  transition: border-color var(--transition-fast) var(--ease-default);
  user-select: none;
}

.diff-option:hover {
  border-color: var(--border-color);
}

.diff-option.selected {
  border-color: var(--accent-color);
}

.diff-option.disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.diff-text {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-secondary);
}

.diff-option.selected .diff-text {
  color: var(--text-primary);
}

/* ── 响应式 ── */
@media (max-width: 768px) {
  .difficulty-row {
    grid-template-columns: 1fr;
  }

  .diff-grid {
    grid-template-columns: repeat(4, 1fr);
  }
}

@media (max-width: 480px) {
  .diff-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
