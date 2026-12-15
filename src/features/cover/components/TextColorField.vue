<script setup lang="ts">
defineProps<{
  modelValue: string;
  error?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'touch'): void;
}>();

function updateColor(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).value.toLowerCase());
}
</script>

<template>
  <div class="design-field">
    <label for="text-color">ពណ៌អក្សរ</label>
    <div class="color-row">
      <input
        id="text-color"
        name="text-color"
        type="color"
        aria-required="true"
        :value="modelValue"
        :aria-invalid="error ? 'true' : 'false'"
        :aria-describedby="error ? 'text-color-value text-color-error' : 'text-color-value'"
        @input="updateColor"
        @change="emit('touch')"
        @blur="emit('touch')"
      />
      <code id="text-color-value" class="color-value" data-testid="text-color-value">{{
        modelValue
      }}</code>
    </div>
    <p v-if="error" id="text-color-error" class="field-error" role="alert" aria-atomic="true">
      {{ error }}
    </p>
  </div>
</template>
