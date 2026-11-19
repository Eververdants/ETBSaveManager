<template>
  <Teleport to="body">
    <Transition name="modal-fade" appear>
      <div v-if="visible" class="inventory-item-selector" @click.self="close">
        <Transition name="modal-scale" appear>
          <div class="selector-modal" role="dialog" :aria-label="$t('inventory.selectItem')" aria-modal="true">
            <div class="modal-header">
              <h3>{{ $t("inventory.selectItem") }}</h3>
              <button class="close-btn" @click="close">
                <font-awesome-icon :icon="['fas', 'times']" />
              </button>
            </div>

            <div class="selector-body">
              <div class="modal-toolbar">
                <div class="search-input-wrap">
                  <span class="search-icon" aria-hidden="true">
                    <font-awesome-icon :icon="['fas', 'search']" />
                  </span>
                  <input
                    ref="searchInputRef"
                    v-model="searchQuery"
                    type="text"
                    class="search-input"
                    :placeholder="$t('inventory.searchPlaceholder')"
                  />
                  <button
                    v-if="searchQuery"
                    class="clear-search"
                    type="button"
                    :aria-label="$t('inventory.clearSearch')"
                    @click="clearSearch"
                  >
                    <font-awesome-icon :icon="['fas', 'times']" />
                  </button>
                </div>
                <div class="toolbar-meta">
                  <span class="result-count">{{
                    $t("inventory.resultCount", {
                      count: filteredItems.length,
                      total: availableItems.length,
                    })
                  }}</span>
                  <span v-if="selectedItemLabel" class="selected-badge">{{
                    $t("inventory.currentSelection", { name: selectedItemLabel })
                  }}</span>
                  <button class="remove-btn" type="button" @click="selectItem(null)">
                    {{ $t("inventory.removeItem") }}
                  </button>
                </div>
              </div>

              <TransitionGroup v-if="filteredItems.length" name="item-appear" appear tag="div" class="items-grid">
                <div
                  v-for="item in filteredItems"
                  :key="item.id"
                  class="item-card"
                  :class="{ selected: selectedItem === item.id }"
                  @click="selectItem(item.id)"
                >
                  <div class="item-image-wrapper">
                    <LazyImage
                      :src="`/icons/ETB_UI/${item.image}`"
                      :alt="getItemName(item.id)"
                      image-class="item-image"
                    />
                  </div>
                  <span class="item-name">{{ getItemName(item.id) }}</span>
                </div>
              </TransitionGroup>
              <div v-else class="empty-state-wrapper">
                <div class="empty-state">
                  {{ $t("inventory.searchEmpty") }}
                </div>
                <div v-if="fuzzyResults.length" class="fuzzy-suggestions">
                  <p class="fuzzy-label">{{ $t("inventory.didYouMean") }}</p>
                  <div class="fuzzy-grid">
                    <div
                      v-for="result in fuzzyResults"
                      :key="result.item.id"
                      class="fuzzy-card"
                      :title="`${getItemName(result.item.id)} (${(result.score * 100).toFixed(0)}%)`"
                      @click="selectItem(result.item.id)"
                    >
                      <div class="fuzzy-image-wrapper">
                        <LazyImage
                          :src="`/icons/ETB_UI/${result.item.image}`"
                          :alt="getItemName(result.item.id)"
                          image-class="fuzzy-image"
                        />
                      </div>
                      <span class="fuzzy-name">{{ getItemName(result.item.id) }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, watch, onMounted, onUnmounted, nextTick, toRef } from "vue";
import { useI18n } from "vue-i18n";
import { useInventoryItemSelector } from "@/composables/useInventoryItemSelector";
import LazyImage from "@/components/ui/LazyImage.vue";

const props = defineProps({
  visible: { type: Boolean, default: false },
  selectedItem: { type: String, default: null },
});

const emit = defineEmits(["update:visible", "select"]);

const { t, te } = useI18n({ useScope: "global" });

const getItemName = (itemId) => {
  const translationKey = `inventory.items.${itemId}`;
  return te(translationKey) ? t(translationKey) : itemId;
};

const visibleRef = toRef(props, "visible");
const {
  searchQuery,
  searchInputRef,
  availableItems,
  filteredItems,
  fuzzyResults,
  clearSearch,
  focusSearch,
  resetSearch,
} = useInventoryItemSelector(getItemName);

const selectedItemLabel = computed(() => {
  if (!props.selectedItem) return "";
  return getItemName(props.selectedItem);
});

watch(visibleRef, (isVisible) => {
  if (isVisible) {
    nextTick(() => focusSearch());
  } else {
    resetSearch();
  }
});

const close = () => emit("update:visible", false);
const selectItem = (itemId) => {
  emit("select", itemId);
  close();
};

const handleKeydown = (event) => {
  if (!props.visible) return;
  if (event.key === "Escape") {
    if (searchQuery.value) {
      searchQuery.value = "";
      event.preventDefault();
    } else {
      close();
    }
  }
};

onMounted(() => window.addEventListener("keydown", handleKeydown));
onUnmounted(() => window.removeEventListener("keydown", handleKeydown));
</script>

<style scoped>
.inventory-item-selector {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 20px;
  box-sizing: border-box;
  overflow: auto;
}

.selector-modal {
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-modal);
  box-shadow: 0 8px 16px rgba(0, 0, 0, 0.16);
  width: 90%;
  max-width: 640px;
  height: min(85vh, 720px);
  overflow: hidden;
  position: relative;
  margin: auto;
  display: flex;
  flex-direction: column;
}

/* 淡入淡出动画 - 更流畅 */
.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 0.35s cubic-bezier(0.4, 0, 0.2, 1);
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}

/* 缩放动画 - 增强弹性效果 */
.modal-scale-enter-active,
.modal-scale-leave-active {
  transition:
    transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1),
    opacity 0.35s cubic-bezier(0.4, 0, 0.2, 1);
}

.modal-scale-enter-from {
  opacity: 0;
  transform: scale(0.85) translateY(-30px);
}

.modal-scale-leave-to {
  opacity: 0;
  transform: scale(0.85) translateY(30px);
}

/* 物品出现动画 — 极短淡入淡出，避免搜索键入时整格重排 */
.item-appear-enter-active,
.item-appear-leave-active {
  transition: opacity 0.15s ease;
}

.item-appear-enter-from,
.item-appear-leave-to {
  opacity: 0;
}

.item-appear-move {
  transition: transform 0.2s ease;
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 24px;
  border-bottom: 1px solid var(--divider-color);
}

.modal-header h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
}

.close-btn {
  background: none;
  border: none;
  padding: 8px;
  font-size: 14px;
  cursor: pointer;
  color: var(--text-secondary);
  transition: color 0.15s ease;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
}

.close-btn:hover {
  color: var(--text-primary);
  background: var(--bg-hover);
}

.selector-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 14px 26px 26px;
  flex: 1;
  min-height: 0;
}

.modal-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
  justify-content: space-between;
}

.search-input-wrap {
  position: relative;
  flex: 1 1 260px;
  min-width: 240px;
}

.search-icon {
  position: absolute;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 13px;
  color: var(--text-tertiary);
  pointer-events: none;
}

.search-input {
  width: 100%;
  padding: 10px 36px 10px 38px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-input);
  background: var(--bg-primary);
  color: var(--text-primary);
  outline: none;
  font-size: 13px;
  transition: border-color 0.15s ease;
}

.search-input::placeholder {
  color: var(--text-tertiary);
}

.search-input:hover {
  border-color: var(--border-color-hover, var(--text-tertiary));
}

.search-input:focus {
  border-color: var(--accent-color);
}

.clear-search {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  border: none;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  padding: 4px;
  font-size: 12px;
  border-radius: var(--radius-circle);
  transition: color 0.15s ease;
}

.clear-search:hover {
  color: var(--text-primary);
}

.toolbar-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.result-count {
  font-size: 12px;
  color: var(--text-secondary);
  font-weight: 500;
}

.selected-badge {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-primary);
  background: var(--bg-tertiary);
  padding: 5px 10px;
  border-radius: var(--radius-tag);
  white-space: nowrap;
}

.remove-btn {
  border: 1px solid var(--color-error-border);
  background: transparent;
  color: var(--color-error);
  padding: 6px 12px;
  border-radius: var(--radius-button);
  cursor: pointer;
  transition: background-color 0.15s ease;
  font-size: 12px;
  font-weight: 500;
}

.remove-btn:hover {
  background: var(--color-error-bg);
}

.items-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(105px, 1fr));
  grid-auto-rows: max-content;
  gap: 16px;
  overflow-y: auto;
  padding-right: 6px;
  flex: 1;
  min-height: 0;
  align-content: start;
  align-items: start;
}

.item-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: border-color 0.15s ease;
  background: var(--bg-primary);
  position: relative;
  overflow: hidden;
}

.item-card:hover {
  border-color: var(--border-color-hover, var(--text-tertiary));
}

.item-card.selected {
  border-color: var(--accent-color);
}

.item-image-wrapper {
  width: 50px;
  height: 50px;
  margin-bottom: 10px;
  flex-shrink: 0;
  position: relative;
  z-index: 1;
}

.item-image {
  width: 50px;
  height: 50px;
  object-fit: contain;
  display: block;
  margin-left: auto;
  margin-right: auto;
}

.item-name {
  font-size: 12px;
  text-align: center;
  color: var(--text-primary);
  line-height: 1.3;
  font-weight: 500;
  position: relative;
  z-index: 1;
}

.empty-state {
  padding: 32px 16px;
  text-align: center;
  color: var(--text-tertiary);
  border: 1px dashed var(--border-color);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
}

.empty-state-wrapper {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
}

.fuzzy-suggestions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.fuzzy-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  margin: 0;
  padding: 0 6px;
}

.fuzzy-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(95px, 1fr));
  gap: 12px;
}

.fuzzy-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12px 10px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: border-color 0.15s ease;
  background: var(--bg-primary);
}

.fuzzy-card:hover {
  border-color: var(--border-color-hover, var(--text-tertiary));
}

.fuzzy-image-wrapper {
  width: 42px;
  height: 42px;
  margin-bottom: 8px;
  flex-shrink: 0;
}

.fuzzy-image {
  width: 42px;
  height: 42px;
  object-fit: contain;
  display: block;
  margin-left: auto;
  margin-right: auto;
}

.fuzzy-name {
  font-size: 11px;
  text-align: center;
  color: var(--text-primary);
  line-height: 1.3;
  font-weight: 500;
}

@media (max-width: 768px) {
  .selector-modal {
    width: 95%;
    margin: 16px;
    border-radius: var(--radius-xl);
  }

  .modal-header {
    padding: 18px 20px;
  }

  .modal-header h3 {
    font-size: 17px;
  }

  .selector-body {
    padding: 12px 18px 20px;
    gap: 12px;
  }

  .search-input-wrap {
    min-width: 100%;
  }

  .toolbar-meta {
    width: 100%;
    justify-content: space-between;
  }

  .items-grid {
    grid-template-columns: repeat(auto-fill, minmax(85px, 1fr));
    gap: 12px;
  }

  .item-card {
    padding: 12px;
  }

  .item-image-wrapper {
    width: 44px;
    height: 44px;
  }

  .item-image {
    width: 44px;
    height: 44px;
  }

  .fuzzy-grid {
    grid-template-columns: repeat(auto-fill, minmax(80px, 1fr));
  }
}
</style>
