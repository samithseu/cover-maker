<script setup lang="ts">
import { computed, inject } from 'vue';
import { CUSTOM_FRAME_LIMITS } from '../../../domain/cover/limits';
import type { CoverFormState } from '../../../domain/cover/types';
import { COVER_FORM_RESET_KEY } from '../composables/useCoverForm';
import { useCustomFrameUpload } from '../composables/useCustomFrameUpload';

const model = defineModel<CoverFormState>({ required: true });
const props = defineProps<{
  error?: string;
}>();

const emit = defineEmits<{
  (e: 'touch', field: keyof CoverFormState): void;
}>();

const resetVersion = inject(COVER_FORM_RESET_KEY, undefined);
const { fileInput, uploading, localUploadError, handleFileChange, removeCustomFrame } =
  useCustomFrameUpload(model, {
    touch: (field) => emit('touch', field),
    resetVersion,
  });

const shownError = computed(() => localUploadError.value || props.error);
</script>

<template>
  <div class="design-field" :aria-busy="uploading ? 'true' : 'false'">
    <label for="custom-frame-file">ស៊ុមផ្ទាល់ខ្លួន</label>
    <input
      id="custom-frame-file"
      ref="fileInput"
      name="custom-frame-file"
      type="file"
      accept="image/png,image/jpeg"
      :disabled="uploading"
      :aria-busy="uploading ? 'true' : 'false'"
      :aria-invalid="shownError ? 'true' : 'false'"
      :aria-describedby="shownError ? 'custom-frame-hint custom-frame-error' : 'custom-frame-hint'"
      @change="handleFileChange"
    />
    <p id="custom-frame-hint" class="field-hint">
      PNG ឬ JPEG តែប៉ុណ្ណោះ អតិបរមា {{ CUSTOM_FRAME_LIMITS.maxBytes / (1024 * 1024) }} MiB,
      {{ CUSTOM_FRAME_LIMITS.minDimension }}–{{ CUSTOM_FRAME_LIMITS.maxDimension }} ភីកសែល, មិនលើស
      {{ CUSTOM_FRAME_LIMITS.maxPixels / (1024 * 1024) }}MP។ ប្រើប្រាស់តែក្នុងវគ្គនេះប៉ុណ្ណោះ។
    </p>
    <p v-if="uploading" class="field-hint" role="status" aria-live="polite" aria-atomic="true">
      កំពុងពិនិត្យរូបភាពស៊ុម...
    </p>
    <p
      v-if="shownError"
      id="custom-frame-error"
      class="field-error"
      role="alert"
      aria-atomic="true"
      data-testid="custom-frame-error"
    >
      {{ shownError }}
    </p>
    <button
      v-if="model.customFrame"
      class="btn btn-secondary"
      type="button"
      data-testid="custom-frame-remove"
      @click="removeCustomFrame"
    >
      លុបស៊ុមផ្ទាល់ខ្លួន
    </button>
  </div>
</template>
