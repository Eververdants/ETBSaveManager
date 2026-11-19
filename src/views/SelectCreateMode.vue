<template>
  <div class="select-mode-container">
    <!-- Page content -->
    <div class="mode-page-content">
      <!-- Header -->
      <div class="mode-header">
        <h1 class="mode-title">{{ $t("createMode.title") }}</h1>
      </div>

      <!-- Mode categories -->
      <div class="mode-categories">
        <!-- Single archive creation -->
        <div class="mode-category">
          <h3 class="category-title">{{ $t("createMode.singleArchive") }}</h3>
          <div class="mode-cards single">
            <!-- Classic mode -->
            <div class="mode-card" :class="{ selected: selectedMode === 'classic' }" @click="goToMode('classic')">
              <div class="mode-card-image">
                <LazyImage :src="classicModeImage" alt="Classic Mode" :image-class="'mode-card-img'" />
                <div class="mode-card-overlay">
                  <font-awesome-icon
                    v-if="selectedMode === 'classic'"
                    :icon="['fas', 'check-circle']"
                    class="check-icon"
                  />
                </div>
              </div>
              <div class="mode-card-info">
                <h4 class="mode-card-title">{{ $t("createMode.classic.title") }}</h4>
              </div>
            </div>
          </div>
        </div>

        <!-- Multi archive creation -->
        <div class="mode-category">
          <h3 class="category-title">{{ $t("createMode.multiArchive") }}</h3>
          <div class="mode-cards multi">
            <!-- Quick mode -->
            <div class="mode-card" :class="{ selected: selectedMode === 'quick' }" @click="goToMode('quick')">
              <div class="mode-card-image">
                <LazyImage :src="quickModeImage" alt="Quick Mode" :image-class="'mode-card-img'" />
                <div class="mode-card-overlay">
                  <font-awesome-icon
                    v-if="selectedMode === 'quick'"
                    :icon="['fas', 'check-circle']"
                    class="check-icon"
                  />
                </div>
              </div>
              <div class="mode-card-info">
                <h4 class="mode-card-title">{{ $t("createMode.quick.title") }}</h4>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom back button -->
      <button class="bottom-back-button" @click="goBack">
        <font-awesome-icon :icon="['fas', 'arrow-left']" class="back-icon" />
        <span class="button-text">{{ $t("common.back") }}</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
import { useRouter } from "vue-router";
import LazyImage from "@/components/ui/LazyImage.vue";

const router = useRouter();
const selectedMode = ref(null);
const currentTheme = ref("dark");

const updateTheme = () => {
  const theme = document.documentElement.getAttribute("data-theme") || "dark";
  currentTheme.value = theme;
};

const classicModeImage = computed(() => {
  return currentTheme.value === "light" ? "/images/CAL_JD.jpg" : "/images/CAD_JD.jpg";
});

const quickModeImage = computed(() => {
  return currentTheme.value === "light" ? "/images/CAL_KS.jpg" : "/images/CAD_KS.jpg";
});

let themeObserver = null;

onMounted(() => {
  updateTheme();
  themeObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.attributeName === "data-theme") {
        updateTheme();
      }
    });
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
});

onUnmounted(() => {
  if (themeObserver) {
    themeObserver.disconnect();
  }
});

const goBack = () => {
  router.back();
};

const goToMode = (mode) => {
  selectedMode.value = mode;

  const modeRoutes = {
    classic: "/create-archive",
    quick: "/quick-create-archive",
  };

  if (modeRoutes[mode]) {
    router.push(modeRoutes[mode]);
  }
};
</script>

<style scoped>
.select-mode-container {
  height: calc(100vh - 38px);
  background: var(--bg-primary);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
}

.mode-page-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-6);
  overflow: hidden;
  position: relative;
}

.mode-header {
  text-align: center;
  margin-bottom: var(--space-6);
  flex-shrink: 0;
}

.mode-title {
  font-size: 1.5rem;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0;
}

.mode-categories {
  display: flex;
  gap: var(--space-8);
  width: 100%;
  max-width: 1000px;
  flex-shrink: 0;
}

.mode-category {
  flex: 1;
}

.category-title {
  font-size: 0.8rem;
  font-weight: 500;
  color: var(--text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin: 0 0 var(--space-3);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--divider-light);
}

.mode-cards {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.mode-card {
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  overflow: hidden;
  cursor: pointer;
  transition: border-color 0.15s ease;
  display: flex;
  flex-direction: row;
  height: 120px;
}

.mode-card:hover {
  border-color: var(--border-color-hover, var(--text-tertiary));
}

.mode-card.selected {
  border-color: var(--accent-color);
}

.mode-card-image {
  position: relative;
  width: 180px;
  height: 100%;
  flex-shrink: 0;
  overflow: hidden;
}

.mode-card-image .lazy-image-container img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.mode-card-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.mode-card.selected .mode-card-overlay {
  opacity: 1;
  background: rgba(var(--accent-color-rgb), 0.3);
}

.mode-card-overlay .check-icon {
  font-size: 2rem;
  color: white;
}

.mode-card-info {
  flex: 1;
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.mode-card-title {
  font-size: 1rem;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0;
}

/* Responsive design */
@media (max-width: 900px) {
  .mode-categories {
    flex-direction: column;
    gap: var(--space-6);
  }

  .mode-card {
    height: 100px;
  }

  .mode-card-image {
    width: 150px;
  }
}

@media (max-width: 768px) {
  .mode-page-content {
    padding: var(--space-8) var(--space-4) var(--space-4);
  }

  .mode-header {
    margin-bottom: var(--space-4);
  }

  .mode-title {
    font-size: 1.25rem;
  }

  .mode-card {
    height: 90px;
  }

  .mode-card-image {
    width: 120px;
  }

  .mode-card-title {
    font-size: 0.9rem;
  }
}

/* Bottom back button */
.bottom-back-button {
  margin-top: var(--space-8);
  align-self: center;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: 8px 16px;
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-button);
  color: var(--text-primary);
  cursor: pointer;
  transition: background-color 0.15s ease;
  z-index: 10;
}

.bottom-back-button:hover {
  background: var(--bg-hover);
}

.bottom-back-button:active {
  transform: scale(0.98);
}

.back-icon {
  font-size: 13px;
  color: var(--text-secondary);
}

.button-text {
  font-size: 14px;
  font-weight: 500;
}

@media (max-width: 768px) {
  .bottom-back-button {
    margin-top: var(--space-6);
  }
}

@media (max-width: 480px) {
  .mode-card {
    height: 80px;
  }

  .mode-card-image {
    width: 100px;
  }
}
</style>
