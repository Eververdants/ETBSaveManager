<template>
  <div class="basic-sections">
    <ArchiveNameCard
      :model-value="name"
      :title="$t('editArchive.basicInfo')"
      :label="$t('editArchive.archiveName')"
      :placeholder="$t('editArchive.archiveNamePlaceholder')"
      :conflict-text="nameConflict ? $t('editArchive.nameTakenConflict', { name: nameConflict }) : ''"
      :suggestion="nameSuggestion"
      @update:model-value="$emit('update:name', $event)"
      @use-suggestion="$emit('use-suggested-name')"
    />

    <DifficultySelector
      i18n-prefix="editArchive"
      :title="$t('editArchive.difficulty')"
      :archive-difficulty="archiveDifficulty"
      :actual-difficulty="actualDifficulty"
      @update:archive-difficulty="$emit('update:archiveDifficulty', $event)"
      @update:actual-difficulty="$emit('update:actualDifficulty', $event)"
    />

    <!-- Quick Action -->
    <button type="button" class="settings-card action-card" @click="$emit('unlock-hub-doors')">
      <div class="action-card-body">
        <span class="action-card-title">
          <font-awesome-icon :icon="['fas', 'door-open']" />
          {{ $t("editArchive.unlockAllHubDoors") }}
        </span>
        <span class="action-card-arrow">
          <font-awesome-icon :icon="['fas', 'chevron-right']" />
        </span>
      </div>
    </button>
  </div>
</template>

<script setup>
import ArchiveNameCard from "@/components/archive/ArchiveNameCard.vue";
import DifficultySelector from "@/components/archive/DifficultySelector.vue";

defineProps({
  name: { type: String, default: "" },
  archiveDifficulty: { type: String, default: "normal" },
  actualDifficulty: { type: String, default: "normal" },
  // Live name-conflict state from useArchiveNameCheck (parent-owned);
  // keeping the archive's own name is never flagged as a conflict.
  nameConflict: { type: String, default: "" },
  nameSuggestion: { type: String, default: "" },
});

defineEmits([
  "update:name",
  "update:archiveDifficulty",
  "update:actualDifficulty",
  "use-suggested-name",
  "unlock-hub-doors",
]);
</script>

<style scoped>
.basic-sections {
  display: flex;
  flex-direction: column;
  gap: 24px;
  max-width: 780px;
  margin: 0 auto;
}

/* Card shared with the action card below */
.settings-card {
  background: var(--bg-secondary);
  border-radius: var(--radius-lg);
  padding: 16px;
  border: 1px solid var(--border-color);
}

/* Quick action card */
.action-card {
  cursor: pointer;
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  transition: border-color var(--transition-fast) var(--ease-default);
  /* Button reset: override default <button> styles */
  font-family: inherit;
  font-size: inherit;
  text-align: inherit;
  width: 100%;
  padding: 16px;
  outline: none;
  -webkit-user-select: none;
  user-select: none;
}

.action-card:hover {
  border-color: var(--border-color-hover, var(--text-tertiary));
}

.action-card:focus-visible {
  outline: 2px solid var(--accent-color);
  outline-offset: 2px;
}

.action-card-body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.action-card-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-primary);
  display: flex;
  align-items: center;
  gap: 10px;
}

.action-card-title svg {
  color: var(--text-secondary);
  font-size: 16px;
}

.action-card-arrow {
  color: var(--text-tertiary);
  font-size: 14px;
  flex-shrink: 0;
}

@media (max-width: 480px) {
  .settings-card {
    padding: 12px;
  }
}
</style>
