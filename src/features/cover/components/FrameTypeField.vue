<script setup lang="ts">
import { DEFAULT_FRAME_ID } from '../../../domain/cover/defaults';
import { CUSTOM_FRAME_ID, isFrameId } from '../../../domain/cover/frames';
import type { FrameChoice } from '../../../domain/cover/types';
import { FRAME_MANIFEST } from '../../../shared/assets/frameAssets';

const props = defineProps<{
  modelValue: FrameChoice;
  hasCustomFrame: boolean;
  customFrameName?: string;
  error?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: FrameChoice): void;
  (e: 'touch'): void;
}>();

function updateFrame(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  let frameId: FrameChoice = DEFAULT_FRAME_ID;
  if (value === CUSTOM_FRAME_ID && props.hasCustomFrame) {
    frameId = CUSTOM_FRAME_ID;
  } else if (isFrameId(value)) {
    frameId = value;
  }
  emit('update:modelValue', frameId);
  emit('touch');
}
</script>

<template>
  <div class="design-field">
    <label for="border-type">ប្រភេទស៊ុម</label>
    <select
      id="border-type"
      name="border-type"
      required
      aria-required="true"
      :value="modelValue"
      :aria-invalid="error ? 'true' : 'false'"
      :aria-describedby="error ? 'border-type-error' : undefined"
      @change="updateFrame"
      @blur="emit('touch')"
    >
      <option value="" hidden disabled>ជ្រើសរើសប្រភេទស៊ុម...</option>
      <option v-for="frame in FRAME_MANIFEST" :key="frame.id" :value="frame.id">
        {{ frame.label }}
      </option>
      <option v-if="hasCustomFrame || modelValue === CUSTOM_FRAME_ID" :value="CUSTOM_FRAME_ID">
        {{ customFrameName ? `ស៊ុមផ្ទាល់ខ្លួន (${customFrameName})` : 'ស៊ុមផ្ទាល់ខ្លួន' }}
      </option>
    </select>
    <p v-if="error" id="border-type-error" class="field-error" role="alert" aria-atomic="true">
      {{ error }}
    </p>
  </div>
</template>
