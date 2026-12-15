<script setup lang="ts">
import { provide, reactive, watch } from 'vue';
import CoverForm from '../features/cover/components/CoverForm.vue';
import CoverPreview from '../features/cover/components/CoverPreview.vue';
import { useCoverDraft } from '../features/cover/composables/useCoverDraft';
import { COVER_FORM_RESET_KEY, useCoverForm } from '../features/cover/composables/useCoverForm';
import { usePdfDownload } from '../features/cover/composables/usePdfDownload';
import { useRestoreAnnouncement } from '../features/cover/composables/useRestoreAnnouncement';
import { loadCoverDraft } from '../features/cover/services/draftStorage';
import { emptyFormState } from '../domain/cover/defaults';
import type { CoverFormState } from '../domain/cover/types';
import { useCoverEngine } from '../engine/index';

const initialDraft = loadCoverDraft();
const formState = reactive<CoverFormState>(initialDraft ?? emptyFormState());
const { restored, clearPersistedDraft } = useCoverDraft(formState, {
  restored: initialDraft !== null,
});
const restoreAnnouncement = useRestoreAnnouncement(restored);

const { status, error, progress, previewUrl, exporting, schedulePreview, exportPdf, clearOutput } =
  useCoverEngine();
const {
  validation,
  visibleErrors,
  submitAttempted,
  resetVersion,
  handleFormUpdate,
  handleTouch,
  handleClear,
  markAllTouched,
  focusFirstInvalidField,
} = useCoverForm(formState, { clearPersistedDraft, clearOutput });
provide(COVER_FORM_RESET_KEY, resetVersion);

const { downloadPdf } = usePdfDownload(exportPdf);

watch(
  () => (validation.value.ok ? validation.value.input : null),
  (input) => {
    schedulePreview(input);
  },
  { immediate: true },
);

async function handleDownload(): Promise<void> {
  submitAttempted.value = true;
  if (!validation.value.ok) {
    markAllTouched();
    await focusFirstInvalidField();
    return;
  }
  try {
    await downloadPdf(validation.value.input);
  } catch {
    // The error is captured and exposed by useCoverEngine.
  }
}
</script>

<template>
  <p
    class="sr-only"
    role="status"
    aria-live="polite"
    aria-atomic="true"
    data-testid="draft-restore-status"
  >
    {{ restoreAnnouncement }}
  </p>
  <main class="app-shell">
    <div class="controls-pane">
      <CoverForm
        :model-value="formState"
        :errors="visibleErrors"
        :exporting="exporting"
        @update:model-value="handleFormUpdate"
        @touch="handleTouch"
        @clear="handleClear"
        @download="handleDownload"
      />
    </div>
    <div class="preview-pane">
      <CoverPreview
        :preview-url="previewUrl"
        :status="status"
        :error="error"
        :progress="progress"
      />
    </div>
  </main>
</template>
