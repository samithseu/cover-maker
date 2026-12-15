<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import CoverForm from './components/CoverForm.vue';
import CoverPreview from './components/CoverPreview.vue';
import { useCoverDraft } from './composables/useCoverDraft';
import { useCoverEngine } from './composables/useCoverEngine';
import { loadCoverDraft } from './cover/draftStorage';
import { emptyFormState, validateCoverForm } from './cover/validation';
import type { CoverFormState, FieldErrors } from './cover/types';

const initialDraft = loadCoverDraft();
const formState = reactive<CoverFormState>(initialDraft ?? emptyFormState());
const { restored, clearPersistedDraft } = useCoverDraft(formState, {
  restored: initialDraft !== null,
});
const restoreAnnouncement = ref('');
const RESTORE_ANNOUNCEMENT_TEXT = 'បានស្ដារសេចក្តីព្រាងដែលបានរក្សាទុក';

onMounted(() => {
  if (restored.value) {
    restoreAnnouncement.value = RESTORE_ANNOUNCEMENT_TEXT;
  }
});

const FIELD_FOCUS_ORDER: ReadonlyArray<{ errorKey: keyof FieldErrors; fieldId: string }> = [
  { errorKey: 'school', fieldId: 'school' },
  { errorKey: 'grade', fieldId: 'grade' },
  { errorKey: 'subjects', fieldId: 'book' },
  { errorKey: 'name', fieldId: 'name' },
  { errorKey: 'year', fieldId: 'year' },
  { errorKey: 'frameId', fieldId: 'border-type' },
  { errorKey: 'customFrame', fieldId: 'custom-frame-file' },
  { errorKey: 'paperSize', fieldId: 'paper-size' },
  { errorKey: 'fontSizePt', fieldId: 'font-size' },
  { errorKey: 'textGapPt', fieldId: 'text-gap' },
  { errorKey: 'textColor', fieldId: 'text-color' },
];
const touched = reactive<Record<keyof CoverFormState, boolean>>({
  school: false,
  grade: false,
  subjectsText: false,
  name: false,
  year: false,
  frameId: false,
  customFrame: false,
  paperSize: false,
  fontSizePt: false,
  textGapPt: false,
  textColor: false,
});
const submitAttempted = ref(false);

const { status, error, progress, previewUrl, exporting, schedulePreview, exportPdf, clearOutput } =
  useCoverEngine();
const validation = computed(() => validateCoverForm(formState));

const visibleErrors = computed<FieldErrors>(() => {
  if (validation.value.ok) {
    return {};
  }
  const result: FieldErrors = {};
  const source = validation.value.errors;
  const mapping: Array<[keyof CoverFormState, keyof FieldErrors]> = [
    ['school', 'school'],
    ['grade', 'grade'],
    ['subjectsText', 'subjects'],
    ['name', 'name'],
    ['year', 'year'],
    ['frameId', 'frameId'],
    ['customFrame', 'customFrame'],
    ['paperSize', 'paperSize'],
    ['fontSizePt', 'fontSizePt'],
    ['textGapPt', 'textGapPt'],
    ['textColor', 'textColor'],
  ];
  for (const [stateKey, errorKey] of mapping) {
    if ((touched[stateKey] || submitAttempted.value) && source[errorKey]) {
      result[errorKey] = source[errorKey];
    }
  }
  return result;
});

watch(
  () => (validation.value.ok ? validation.value.input : null),
  (input) => {
    if (input) {
      schedulePreview(input);
    } else {
      schedulePreview(null);
    }
  },
  { immediate: true },
);

function handleFormUpdate(next: CoverFormState): void {
  const previous = { ...formState };
  Object.assign(formState, next);
  for (const key of Object.keys(next) as Array<keyof CoverFormState>) {
    if (previous[key] !== next[key]) {
      touched[key] = true;
    }
  }
}

function handleTouch(field: keyof CoverFormState): void {
  touched[field] = true;
}

function handleClear(): void {
  clearPersistedDraft();
  Object.assign(formState, emptyFormState());
  for (const key of Object.keys(touched) as Array<keyof CoverFormState>) {
    touched[key] = false;
  }
  submitAttempted.value = false;
  clearOutput();
}

async function focusFirstInvalidField(): Promise<void> {
  await nextTick();
  const result = validation.value;
  if (result.ok) {
    return;
  }
  const first = FIELD_FOCUS_ORDER.find(({ errorKey }) => result.errors[errorKey]);
  if (!first) {
    return;
  }
  const element = document.getElementById(first.fieldId);
  if (element instanceof HTMLElement) {
    element.focus();
  }
}

async function handleDownload(): Promise<void> {
  submitAttempted.value = true;
  if (!validation.value.ok) {
    for (const key of Object.keys(touched) as Array<keyof CoverFormState>) {
      touched[key] = true;
    }
    await focusFirstInvalidField();
    return;
  }
  try {
    const blob = await exportPdf(validation.value.input);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cover-maker.pdf';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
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
