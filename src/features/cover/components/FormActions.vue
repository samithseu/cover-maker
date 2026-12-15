<script setup lang="ts">
defineProps<{
  exporting: boolean;
}>();

const emit = defineEmits<{
  (e: 'clear'): void;
  (e: 'download'): void;
}>();
</script>

<template>
  <div class="button-group">
    <button
      class="btn btn-clear"
      type="button"
      data-testid="clear-button"
      :disabled="exporting"
      @click="emit('clear')"
    >
      សម្អាត
    </button>
    <button
      class="btn btn-print"
      type="button"
      data-testid="download-button"
      :disabled="exporting"
      :aria-busy="exporting ? 'true' : 'false'"
      @click="emit('download')"
    >
      {{ exporting ? 'កំពុងបង្កើត PDF...' : 'ទាញយក PDF' }}
    </button>
  </div>
</template>
