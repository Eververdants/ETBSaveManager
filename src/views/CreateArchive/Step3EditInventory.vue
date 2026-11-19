<template>
  <div class="step-content" data-step="3">
    <div class="players-layout">
      <PlayerManager
        :players="players"
        :active-player-index="activePlayerIndex"
        :new-steam-id="newSteamId"
        :player-input-message="playerInputMessage"
        :player-input-message-type="playerInputMessageType"
        title-key="createArchive.playerManagement"
        steam-id-placeholder-key="createArchive.steamIdPlaceholder"
        :show-sanity="true"
        @update:new-steam-id="$emit('update:newSteamId', $event)"
        @add-steam-id="$emit('add-steam-id')"
        @remove-player="$emit('remove-player', $event)"
        @select-player="$emit('select-player', $event)"
      />

      <div v-if="activePlayerIndex !== -1 && players[activePlayerIndex]" class="player-detail-section">
        <div class="detail-header">
          <Transition name="player-name-switch" mode="out-in">
            <span :key="activePlayerIndex">
              {{
                players[activePlayerIndex].username ||
                (players[activePlayerIndex].isOfflinePlayer
                  ? `${players[activePlayerIndex].steamId}${t("common.localPlayerSuffix")}`
                  : players[activePlayerIndex].steamId)
              }}
            </span>
          </Transition>
        </div>

        <Transition name="player-detail-grid-switch" mode="out-in">
          <PlayerDetailPanel
            :key="activePlayerIndex"
            :player="players[activePlayerIndex]"
            slot-label-prefix="createArchive"
            @edit-slot="(slotIndex) => $emit('edit-slot', activePlayerIndex, slotIndex)"
            @sanity-change="(sanity) => $emit('update-player-sanity', { playerIndex: activePlayerIndex, sanity })"
          />
        </Transition>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useI18n } from "vue-i18n";
import PlayerManager from "@/components/system/PlayerManager.vue";
import PlayerDetailPanel from "@/components/player/PlayerDetailPanel.vue";

const { t } = useI18n({ useScope: "global" });

defineProps({
  newSteamId: { type: String, default: "" },
  players: { type: Array, default: () => [] },
  activePlayerIndex: { type: Number, default: -1 },
  playerInputMessage: { type: String, default: "" },
  playerInputMessageType: { type: String, default: "" },
});

defineEmits([
  "update:newSteamId",
  "add-steam-id",
  "remove-player",
  "select-player",
  "edit-slot",
  "update-player-sanity",
]);
</script>

<style scoped>
/* Backpack editing area */
.step-content {
  height: 100%;
  min-height: 0;
}

.players-layout {
  display: grid;
  grid-template-columns: 340px 1fr;
  gap: 24px;
  padding: 4px;
  min-height: 0;
  height: 100%;
  align-items: stretch;
}

:deep(.player-list-section) {
  height: 100%;
  min-height: 0;
}

.player-detail-section {
  background: var(--bg-secondary);
  border-radius: var(--radius-card);
  padding: 16px;
  border: 1px solid var(--border-color);
  min-height: 0;
  overflow-y: auto;
}

.player-name-switch-enter-active,
.player-name-switch-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.player-name-switch-enter-from {
  opacity: 0;
  transform: translateY(4px);
}

.player-name-switch-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.player-detail-grid-switch-enter-active,
.player-detail-grid-switch-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.player-detail-grid-switch-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.player-detail-grid-switch-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.form-section-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0 0 12px 0;
}

.detail-header {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  padding-bottom: 12px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--divider-color);
}

@media (max-width: 768px) {
  .players-layout {
    grid-template-columns: 1fr;
  }
}
</style>
