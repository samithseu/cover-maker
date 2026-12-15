<script setup lang="ts">
import { TEXT_STYLE_LIMITS } from '../../../domain/cover/limits';
import type { CoverFormState, FieldErrors } from '../../../domain/cover/types';
import CustomFrameField from './CustomFrameField.vue';
import FrameTypeField from './FrameTypeField.vue';
import PaperSizeField from './PaperSizeField.vue';
import RangeField from './RangeField.vue';
import TextColorField from './TextColorField.vue';

const model = defineModel<CoverFormState>({ required: true });

defineProps<{
  errors: FieldErrors;
}>();

const emit = defineEmits<{
  (e: 'touch', field: keyof CoverFormState): void;
}>();

function updateField<K extends keyof CoverFormState>(field: K, value: CoverFormState[K]): void {
  model.value = { ...model.value, [field]: value };
}

function updateCustomFrame(next: CoverFormState): void {
  model.value = next;
}

function touch(field: keyof CoverFormState): void {
  emit('touch', field);
}
</script>

<template>
  <fieldset class="design-controls">
    <legend>កំណត់រចនាបថគម្រប</legend>

    <PaperSizeField
      :model-value="model.paperSize"
      :error="errors.paperSize"
      @update:model-value="updateField('paperSize', $event)"
      @touch="touch('paperSize')"
    />

    <RangeField
      id="font-size"
      name="font-size"
      label="ទំហំអក្សរ"
      :min="TEXT_STYLE_LIMITS.fontSizeMinPt"
      :max="TEXT_STYLE_LIMITS.fontSizeMaxPt"
      :step="TEXT_STYLE_LIMITS.fontSizeStepPt"
      :model-value="model.fontSizePt"
      :error="errors.fontSizePt"
      @update:model-value="updateField('fontSizePt', $event)"
      @touch="touch('fontSizePt')"
    />

    <RangeField
      id="text-gap"
      name="text-gap"
      label="គម្លាតរវាងបន្ទាត់"
      :min="TEXT_STYLE_LIMITS.textGapMinPt"
      :max="TEXT_STYLE_LIMITS.textGapMaxPt"
      :step="TEXT_STYLE_LIMITS.textGapStepPt"
      :model-value="model.textGapPt"
      :error="errors.textGapPt"
      @update:model-value="updateField('textGapPt', $event)"
      @touch="touch('textGapPt')"
    />

    <TextColorField
      :model-value="model.textColor"
      :error="errors.textColor"
      @update:model-value="updateField('textColor', $event)"
      @touch="touch('textColor')"
    />

    <FrameTypeField
      :model-value="model.frameId"
      :has-custom-frame="Boolean(model.customFrame)"
      :custom-frame-name="model.customFrame?.name"
      :error="errors.frameId"
      @update:model-value="updateField('frameId', $event)"
      @touch="touch('frameId')"
    />

    <CustomFrameField
      :model-value="model"
      :error="errors.customFrame"
      @update:model-value="updateCustomFrame"
      @touch="touch"
    />
  </fieldset>
</template>
