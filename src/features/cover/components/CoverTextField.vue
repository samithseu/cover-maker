<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    id: string;
    name: string;
    label: string;
    modelValue: string;
    placeholder: string;
    error?: string;
    fieldType?: 'text' | 'textarea';
    autocomplete?: string;
  }>(),
  { fieldType: 'text' },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'touch'): void;
}>();

const errorId = computed(() => `${props.id}-error`);

function inputValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
}
</script>

<template>
  <div class="input-group">
    <label :for="id">{{ label }}</label>
    <textarea
      v-if="fieldType === 'textarea'"
      :id="id"
      :name="name"
      required
      aria-required="true"
      :placeholder="placeholder"
      :value="modelValue"
      :aria-invalid="error ? 'true' : 'false'"
      :aria-describedby="error ? errorId : undefined"
      @input="emit('update:modelValue', inputValue($event))"
      @blur="emit('touch')"
    />
    <input
      v-else
      :id="id"
      :name="name"
      type="text"
      :autocomplete="autocomplete"
      required
      aria-required="true"
      :placeholder="placeholder"
      :value="modelValue"
      :aria-invalid="error ? 'true' : 'false'"
      :aria-describedby="error ? errorId : undefined"
      @input="emit('update:modelValue', inputValue($event))"
      @blur="emit('touch')"
    />
    <p v-if="error" :id="errorId" class="field-error" role="alert" aria-atomic="true">
      {{ error }}
    </p>
  </div>
</template>
