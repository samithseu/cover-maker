<script setup lang="ts">
defineProps<{
  id: string;
  name: string;
  label: string;
  modelValue: number;
  min: number;
  max: number;
  step: number;
  error?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: number): void;
  (e: 'touch'): void;
}>();

function updateRange(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value);
  if (Number.isFinite(value)) {
    emit('update:modelValue', value);
  }
}
</script>

<template>
  <div class="design-field">
    <div class="range-label-row">
      <label :for="id">{{ label }}</label>
      <output :id="`${id}-value`" class="range-value" :for="id">{{ modelValue }}pt</output>
    </div>
    <input
      :id="id"
      :name="name"
      type="range"
      aria-required="true"
      :min="min"
      :max="max"
      :step="step"
      :value="modelValue"
      :aria-valuetext="`${modelValue}pt`"
      :aria-invalid="error ? 'true' : 'false'"
      :aria-describedby="error ? `${id}-value ${id}-error` : `${id}-value`"
      @input="updateRange"
      @change="emit('touch')"
      @blur="emit('touch')"
    />
    <p v-if="error" :id="`${id}-error`" class="field-error" role="alert" aria-atomic="true">
      {{ error }}
    </p>
  </div>
</template>
