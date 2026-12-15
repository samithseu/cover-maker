<script setup lang="ts">
import { PAPER_SIZES, isPaperSize } from '../../../domain/cover/papers';
import type { PaperSizeId } from '../../../domain/cover/types';

defineProps<{
  modelValue: PaperSizeId;
  error?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: PaperSizeId): void;
  (e: 'touch'): void;
}>();

function updatePaper(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (isPaperSize(value)) {
    emit('update:modelValue', value);
    emit('touch');
  }
}
</script>

<template>
  <div class="design-field">
    <label for="paper-size">ទំហំក្រដាស</label>
    <select
      id="paper-size"
      name="paper-size"
      required
      aria-required="true"
      :value="modelValue"
      :aria-invalid="error ? 'true' : 'false'"
      :aria-describedby="error ? 'paper-size-error' : undefined"
      @change="updatePaper"
      @blur="emit('touch')"
    >
      <option v-for="paper in PAPER_SIZES" :key="paper.id" :value="paper.id">
        {{ paper.label }} ({{ paper.panelWidthMm }} × {{ paper.panelHeightMm }} mm)
      </option>
    </select>
    <p v-if="error" id="paper-size-error" class="field-error" role="alert" aria-atomic="true">
      {{ error }}
    </p>
  </div>
</template>
