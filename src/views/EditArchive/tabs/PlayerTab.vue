<template>
  <div class="players-layout">
    <!-- Player list -->
    <PlayerManager
      :players="players"
      :active-player-index="activePlayerIndex"
      :new-steam-id="newSteamId"
      :player-input-message="playerInputMessage"
      :player-input-message-type="playerInputMessageType"
      :show-sanity="true"
      @update:new-steam-id="$emit('update:newSteamId', $event)"
      @add-steam-id="$emit('add-steam-id')"
      @remove-player="$emit('remove-player', $event)"
      @select-player="$emit('select-player', $event)"
    />

    <!-- Player details -->
    <div v-if="activePlayerIndex !== -1 && players.length > 0" class="player-detail-section">
      <div class="detail-header">
        <Transition name="player-name-switch" mode="out-in">
          <span :key="activePlayerIndex">{{ getCurrentPlayerDisplayName() }}</span>
        </Transition>
      </div>

      <!-- Steam ID 编辑 -->
      <div class="steamid-edit-row">
        <span class="steamid-label">
          <font-awesome-icon :icon="['fab', 'steam']" />
          {{ $t("common.steamId") }}
        </span>
        <input
          v-model="currentPlayerSteamId"
          type="text"
          class="steamid-input"
          @blur="onSteamIdBlur"
          @keyup.enter="onSteamIdBlur"
        />
      </div>

      <Transition name="player-detail-grid-switch" mode="out-in">
        <PlayerDetailPanel
          :key="activePlayerIndex"
          :player="players[activePlayerIndex]"
          slot-label-prefix="editArchive"
          @edit-slot="(slotIndex) => $emit('edit-slot', activePlayerIndex, slotIndex)"
          @sanity-change="(sanity) => $emit('sanity-change', { playerIndex: activePlayerIndex, sanity })"
        />
      </Transition>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import PlayerManager from "@/components/system/PlayerManager.vue";
import PlayerDetailPanel from "@/components/player/PlayerDetailPanel.vue";

const props = defineProps({
  players: { type: Array, default: () => [] },
  activePlayerIndex: { type: Number, default: -1 },
  newSteamId: { type: String, default: "" },
  playerInputMessage: { type: String, default: "" },
  playerInputMessageType: { type: String, default: "" },
});

const emit = defineEmits([
  "update:newSteamId",
  "add-steam-id",
  "remove-player",
  "select-player",
  "edit-slot",
  "sanity-change",
  "steam-id-change",
  "steam-id-error",
]);

const { t } = useI18n({ useScope: "global" });

const currentPlayerSteamId = ref("");

// Keep the inline editor in sync when the selection changes
watch(
  () => props.activePlayerIndex,
  (index) => {
    currentPlayerSteamId.value = props.players[index]?.steamId ?? "";
  },
  { immediate: true },
);

const getCurrentPlayerDisplayName = () => {
  const player = props.players[props.activePlayerIndex];
  if (!player) return "";
  return player.username || t("common.playerNameDisplay", { id: player.steamId });
};

const onSteamIdBlur = () => {
  const player = props.players[props.activePlayerIndex];
  if (!player) return;
  const val = currentPlayerSteamId.value.trim();
  if (!val || !/^\d+$/.test(val)) {
    currentPlayerSteamId.value = player.steamId;
    return;
  }
  // Same rules as addPlayer: an online id is 17 digits and must be unique.
  // Two players sharing an id overwrite each other's inventory/sanity on
  // save (both are keyed by steam id).
  if (val.length !== 17) {
    emit("steam-id-error", t("editArchive.steamIdLengthError"));
    currentPlayerSteamId.value = player.steamId;
    return;
  }
  if (props.players.some((p, i) => i !== props.activePlayerIndex && p.steamId === val)) {
    emit("steam-id-error", t("editArchive.steamIdDuplicate", { steamId: val }));
    currentPlayerSteamId.value = player.steamId;
    return;
  }
  emit("steam-id-change", { playerIndex: props.activePlayerIndex, steamId: val });
};
</script>

<style scoped>
.players-layout {
  display: grid;
  grid-template-columns: 320px 1fr;
  gap: 20px;
  height: 100%;
  min-height: 0;
  max-height: 100%;
  position: relative;
}

/* Right panel - Player details */
.player-detail-section {
  background: var(--bg-secondary);
  border-radius: var(--radius-card);
  border: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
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

.player-detail-section {
  padding: 16px;
  overflow-y: auto;
  flex: 1;
}

.steamid-edit-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 12px;
  margin-bottom: 16px;
  background: var(--bg-tertiary);
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
}

.steamid-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-secondary);
  white-space: nowrap;
  flex-shrink: 0;
}

.steamid-label svg {
  color: var(--text-secondary);
  font-size: 16px;
}

.steamid-input {
  flex: 1;
  padding: 8px 12px;
  font-size: 13px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-input);
  background: var(--bg-primary);
  color: var(--text-primary);
  outline: none;
  font-family: "SF Mono", "Consolas", monospace;
  letter-spacing: 0.5px;
  transition: border-color 0.15s ease;
}

.steamid-input:hover {
  border-color: var(--border-color-hover, var(--text-tertiary));
}

.steamid-input:focus {
  border-color: var(--accent-color);
}

.detail-header {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
  padding-bottom: 12px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--border-color);
}

@media (max-width: 900px) {
  .players-layout {
    grid-template-columns: 1fr;
    gap: 16px;
  }
}
</style>
