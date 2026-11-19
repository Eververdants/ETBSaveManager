<template>
  <div class="empty-card">
    <div class="empty-card__icon-wrap">
      <font-awesome-icon :icon="icon" class="empty-card__icon" />
    </div>
    <h3 class="empty-card__title">{{ title }}</h3>
    <p v-if="description" class="empty-card__desc">{{ description }}</p>
    <button v-if="actionText" class="empty-card__action" @click="$emit('action')">
      <font-awesome-icon v-if="actionIcon" :icon="actionIcon" class="empty-card__action-icon" />
      <span>{{ actionText }}</span>
    </button>
    <slot name="action" />
  </div>
</template>

<script setup>
defineProps({
  icon: { type: Array, required: true },
  title: { type: String, required: true },
  description: { type: String, default: "" },
  actionIcon: { type: Array, default: null },
  actionText: { type: String, default: "" },
});

defineEmits(["action"]);
</script>

<style scoped>
.empty-card {
  text-align: center;
  max-width: 420px;
  width: 100%;
  padding: 32px 24px;
}

.empty-card__icon-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  margin-bottom: 16px;
  border-radius: var(--radius-circle);
  background: var(--bg-tertiary);
}

.empty-card__icon {
  font-size: 1.5rem;
  color: var(--text-tertiary);
}

.empty-card__title {
  font-size: 1.05rem;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0 0 8px;
}

.empty-card__desc {
  font-size: 0.9rem;
  line-height: 1.5;
  color: var(--text-tertiary);
  margin: 0 0 24px;
}

/* Action button */
.empty-card__action {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: var(--btn-primary-bg, var(--primary));
  color: var(--btn-primary-text, var(--text-inverse));
  border: none;
  padding: 8px 16px;
  border-radius: var(--radius-button);
  font-size: 0.9rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.empty-card__action:hover {
  background: var(--btn-primary-bg-hover, var(--primary-hover));
}

.empty-card__action:active {
  transform: scale(0.98);
}

.empty-card__action-icon {
  font-size: 0.85rem;
}
</style>
