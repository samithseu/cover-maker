<script setup lang="ts">
import { computed } from 'vue';
import type { CoverEngineErrorState, EngineStatus } from '../composables/useCoverEngine';
import type { ProgressStage } from '../typst/protocol';

const props = defineProps<{
  previewUrl: string | null;
  status: EngineStatus;
  error: CoverEngineErrorState | null;
  progress: ProgressStage | null;
}>();

const busy = computed(() => props.status === 'loading' || props.status === 'compiling');

const statusText = computed(() => {
  if (props.status === 'error') {
    return '';
  }
  if (props.status === 'ready') {
    return 'គម្របរួចរាល់';
  }
  if (props.status === 'loading' || props.status === 'compiling') {
    switch (props.progress) {
      case 'wasm':
        return 'កំពុងផ្ទុកម៉ាស៊ីន Typst...';
      case 'fonts':
        return 'កំពុងផ្ទុកពុម្ពអក្សរ...';
      case 'frame':
        return 'កំពុងផ្ទុកស៊ុម...';
      case 'compile':
        return 'កំពុងបង្កើតគម្រប...';
      default:
        return 'កំពុងរៀបចំគម្រប...';
    }
  }
  return 'បំពេញព័ត៌មាន ដើម្បីមើលគម្របជាមុន';
});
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
