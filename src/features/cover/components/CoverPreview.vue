<script setup lang="ts">
import { computed } from 'vue';
import type { CoverEngineErrorState, EngineStatus, ProgressStage } from '../../../engine/index';
import { previewStatusText } from '../model/previewStatus';

const props = defineProps<{
  previewUrl: string | null;
  status: EngineStatus;
  error: CoverEngineErrorState | null;
  progress: ProgressStage | null;
}>();

const busy = computed(() => props.status === 'loading' || props.status === 'compiling');
const statusText = computed(() => previewStatusText(props.status, props.progress));
</script>

<template>
  <section class="cover-container" aria-label="ការមើលគម្របជាមុន">
    <div class="preview-messages">
      <p
        v-if="statusText"
        class="preview-status"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="preview-status"
        :data-status="status"
      >
        {{ statusText }}
      </p>
      <p
        v-if="error"
        class="preview-error"
        role="alert"
        aria-atomic="true"
        data-testid="preview-error"
        :data-error-code="error.code"
      >
        {{ error.message }}
      </p>
    </div>
    <div class="preview-stage" :aria-busy="busy ? 'true' : 'false'" data-testid="preview-stage">
      <div
        v-if="!previewUrl"
        class="preview-placeholder"
        aria-hidden="true"
        data-testid="preview-placeholder"
      />
      <img
        v-if="previewUrl"
        :src="previewUrl"
        class="cover-preview-image"
        alt="ក្របសៀវភៅដែលបានបង្កើត"
        decoding="async"
        draggable="false"
        data-testid="cover-preview"
      />
    </div>
  </section>
</template>
