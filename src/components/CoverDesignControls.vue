<script setup lang="ts">
import { markRaw, nextTick, ref, watch } from 'vue';
import { CUSTOM_FRAME_LIMITS, readCustomFrameFile } from '../cover/customFrame';
import { CUSTOM_FRAME_ID, DEFAULT_FRAME_ID, FRAME_MANIFEST, isFrameId } from '../cover/frames';
import { PAPER_SIZES, isPaperSize } from '../cover/papers';
import { TEXT_STYLE_LIMITS } from '../cover/style';
import type { CoverFormState, FieldErrors, FrameChoice, PaperSizeId } from '../cover/types';

const model = defineModel<CoverFormState>({ required: true });

defineProps<{
  errors: FieldErrors;
}>();

const emit = defineEmits<{
  (e: 'touch', field: keyof CoverFormState): void;
}>();

const fileInput = ref<HTMLInputElement | null>(null);
const uploading = ref(false);
const localUploadError = ref<string | null>(null);

function resetFileInput(): void {
  if (fileInput.value) {
    fileInput.value.value = '';
  }
}

function updateField<K extends keyof CoverFormState>(field: K, value: CoverFormState[K]): void {
  model.value = { ...model.value, [field]: value };
}

function updatePaper(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (isPaperSize(value)) {
    const paperSize: PaperSizeId = value;
    updateField('paperSize', paperSize);
    emit('touch', 'paperSize');
  }
}

function updateRange(field: 'fontSizePt' | 'textGapPt', event: Event): void {
  const value = Number((event.target as HTMLInputElement).value);
  if (Number.isFinite(value)) {
    updateField(field, value);
  }
}

function updateColor(event: Event): void {
  updateField('textColor', (event.target as HTMLInputElement).value.toLowerCase());
}

function updateFrame(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  let frameId: FrameChoice = DEFAULT_FRAME_ID;
  if (value === CUSTOM_FRAME_ID && model.value.customFrame) {
    frameId = CUSTOM_FRAME_ID;
  } else if (isFrameId(value)) {
    frameId = value;
  }
  updateField('frameId', frameId);
  emit('touch', 'frameId');
}

async function handleFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) {
    input.value = '';
    return;
  }
  uploading.value = true;
  localUploadError.value = null;
  try {
    const result = await readCustomFrameFile(file);
    if (result.ok) {
      model.value = {
        ...model.value,
        frameId: CUSTOM_FRAME_ID,
        customFrame: markRaw(result.asset),
      };
      emit('touch', 'frameId');
      emit('touch', 'customFrame');
    } else {
      localUploadError.value = result.error;
    }
  } finally {
    input.value = '';
    uploading.value = false;
  }
}

function removeCustomFrame(): void {
  if (uploading.value) {
    return;
  }
  localUploadError.value = null;
  resetFileInput();
  model.value = {
    ...model.value,
    frameId: DEFAULT_FRAME_ID,
    customFrame: null,
  };
  emit('touch', 'frameId');
  emit('touch', 'customFrame');
  void nextTick(() => {
    fileInput.value?.focus();
  });
}

function touch(field: keyof CoverFormState): void {
  emit('touch', field);
}

watch(
  () => model.value.customFrame,
  (asset) => {
    if (!asset) {
      localUploadError.value = null;
      resetFileInput();
    }
  },
);
</script>

<template>
  <fieldset class="design-controls">
    <legend>កំណត់រចនាបថគម្រប</legend>

    <div class="design-field">
      <label for="paper-size">ទំហំក្រដាស</label>
      <select
        id="paper-size"
        name="paper-size"
        required
        aria-required="true"
        :value="model.paperSize"
        :aria-invalid="errors.paperSize ? 'true' : 'false'"
        :aria-describedby="errors.paperSize ? 'paper-size-error' : undefined"
        @change="updatePaper"
        @blur="touch('paperSize')"
      >
        <option v-for="paper in PAPER_SIZES" :key="paper.id" :value="paper.id">
          {{ paper.label }} ({{ paper.panelWidthMm }} × {{ paper.panelHeightMm }} mm)
        </option>
      </select>
      <p
        v-if="errors.paperSize"
        id="paper-size-error"
        class="field-error"
        role="alert"
        aria-atomic="true"
      >
        {{ errors.paperSize }}
      </p>
    </div>

    <div class="design-field">
      <div class="range-label-row">
        <label for="font-size">ទំហំអក្សរ</label>
        <output id="font-size-value" class="range-value" for="font-size"
          >{{ model.fontSizePt }}pt</output
        >
      </div>
      <input
        id="font-size"
        name="font-size"
        type="range"
        aria-required="true"
        :min="TEXT_STYLE_LIMITS.fontSizeMinPt"
        :max="TEXT_STYLE_LIMITS.fontSizeMaxPt"
        :step="TEXT_STYLE_LIMITS.fontSizeStepPt"
        :value="model.fontSizePt"
        :aria-valuetext="`${model.fontSizePt}pt`"
        :aria-invalid="errors.fontSizePt ? 'true' : 'false'"
        :aria-describedby="
          errors.fontSizePt ? 'font-size-value font-size-error' : 'font-size-value'
        "
        @input="updateRange('fontSizePt', $event)"
        @change="touch('fontSizePt')"
        @blur="touch('fontSizePt')"
      />
      <p
        v-if="errors.fontSizePt"
        id="font-size-error"
        class="field-error"
        role="alert"
        aria-atomic="true"
      >
        {{ errors.fontSizePt }}
      </p>
    </div>

    <div class="design-field">
      <div class="range-label-row">
        <label for="text-gap">គម្លាតរវាងបន្ទាត់</label>
        <output id="text-gap-value" class="range-value" for="text-gap"
          >{{ model.textGapPt }}pt</output
        >
      </div>
      <input
        id="text-gap"
        name="text-gap"
        type="range"
        aria-required="true"
        :min="TEXT_STYLE_LIMITS.textGapMinPt"
        :max="TEXT_STYLE_LIMITS.textGapMaxPt"
        :step="TEXT_STYLE_LIMITS.textGapStepPt"
        :value="model.textGapPt"
        :aria-valuetext="`${model.textGapPt}pt`"
        :aria-invalid="errors.textGapPt ? 'true' : 'false'"
        :aria-describedby="errors.textGapPt ? 'text-gap-value text-gap-error' : 'text-gap-value'"
        @input="updateRange('textGapPt', $event)"
        @change="touch('textGapPt')"
        @blur="touch('textGapPt')"
      />
      <p
        v-if="errors.textGapPt"
        id="text-gap-error"
        class="field-error"
        role="alert"
        aria-atomic="true"
      >
        {{ errors.textGapPt }}
      </p>
    </div>

    <div class="design-field">
      <label for="text-color">ពណ៌អក្សរ</label>
      <div class="color-row">
        <input
          id="text-color"
          name="text-color"
          type="color"
          aria-required="true"
          :value="model.textColor"
          :aria-invalid="errors.textColor ? 'true' : 'false'"
          :aria-describedby="
            errors.textColor ? 'text-color-value text-color-error' : 'text-color-value'
          "
          @input="updateColor"
          @change="touch('textColor')"
          @blur="touch('textColor')"
        />
        <code id="text-color-value" class="color-value" data-testid="text-color-value">{{
          model.textColor
        }}</code>
      </div>
      <p
        v-if="errors.textColor"
        id="text-color-error"
        class="field-error"
        role="alert"
        aria-atomic="true"
      >
        {{ errors.textColor }}
      </p>
    </div>

    <div class="design-field">
      <label for="border-type">ប្រភេទស៊ុម</label>
      <select
        id="border-type"
        name="border-type"
        required
        aria-required="true"
        :value="model.frameId"
        :aria-invalid="errors.frameId ? 'true' : 'false'"
        :aria-describedby="errors.frameId ? 'border-type-error' : undefined"
        @change="updateFrame"
        @blur="touch('frameId')"
      >
        <option value="" hidden disabled>ជ្រើសរើសប្រភេទស៊ុម...</option>
        <option v-for="frame in FRAME_MANIFEST" :key="frame.id" :value="frame.id">
          {{ frame.label }}
        </option>
        <option
          v-if="model.customFrame || model.frameId === CUSTOM_FRAME_ID"
          :value="CUSTOM_FRAME_ID"
        >
          {{ model.customFrame ? `ស៊ុមផ្ទាល់ខ្លួន (${model.customFrame.name})` : 'ស៊ុមផ្ទាល់ខ្លួន' }}
        </option>
      </select>
      <p
        v-if="errors.frameId"
        id="border-type-error"
        class="field-error"
        role="alert"
        aria-atomic="true"
      >
        {{ errors.frameId }}
      </p>
    </div>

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
        :aria-invalid="localUploadError || errors.customFrame ? 'true' : 'false'"
        :aria-describedby="
          localUploadError || errors.customFrame
            ? 'custom-frame-hint custom-frame-error'
            : 'custom-frame-hint'
        "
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
        v-if="localUploadError || errors.customFrame"
        id="custom-frame-error"
        class="field-error"
        role="alert"
        aria-atomic="true"
        data-testid="custom-frame-error"
      >
        {{ localUploadError || errors.customFrame }}
      </p>
      <button
        v-if="model.customFrame"
        class="btn btn-secondary"
        type="button"
        data-testid="custom-frame-remove"
        :disabled="uploading"
        @click="removeCustomFrame"
      >
        លុបស៊ុមផ្ទាល់ខ្លួន
      </button>
    </div>
  </fieldset>
</template>
