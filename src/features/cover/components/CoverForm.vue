<script setup lang="ts">
import CoverDesignControls from './CoverDesignControls.vue';
import CoverTextField from './CoverTextField.vue';
import FormActions from './FormActions.vue';
import FormHeader from './FormHeader.vue';
import type { CoverFormState, FieldErrors } from '../../../domain/cover/types';

const model = defineModel<CoverFormState>({ required: true });

defineProps<{
  errors: FieldErrors;
  exporting: boolean;
}>();

const emit = defineEmits<{
  (e: 'touch', field: keyof CoverFormState): void;
  (e: 'clear'): void;
  (e: 'download'): void;
}>();

function updateField<K extends keyof CoverFormState>(field: K, value: CoverFormState[K]): void {
  model.value = { ...model.value, [field]: value };
}

function updateModel(next: CoverFormState): void {
  model.value = next;
}

function touch(field: keyof CoverFormState): void {
  emit('touch', field);
}
</script>

<template>
  <form
    class="input-form"
    novalidate
    aria-labelledby="app-title"
    :aria-busy="exporting ? 'true' : 'false'"
    @submit.prevent
  >
    <FormHeader />

    <CoverTextField
      id="school"
      name="school"
      label="សាលារៀន"
      :model-value="model.school"
      :error="errors.school"
      autocomplete="organization"
      placeholder="បញ្ចូលឈ្មោះសាលា (ឧ. វិទ្យាល័យកំពង់ស្ពឺ)"
      @update:model-value="updateField('school', $event)"
      @touch="touch('school')"
    />

    <CoverTextField
      id="grade"
      name="grade"
      label="ថ្នាក់"
      :model-value="model.grade"
      :error="errors.grade"
      placeholder="បញ្ចូលឈ្មោះថ្នាក់ (ឧ. 11J)"
      @update:model-value="updateField('grade', $event)"
      @touch="touch('grade')"
    />

    <CoverTextField
      id="book"
      name="book"
      label="មុខវិជ្ជា"
      field-type="textarea"
      :model-value="model.subjectsText"
      :error="errors.subjects"
      placeholder="បញ្ចូលមុខវិជ្ជា (ឧ. ភាសាខ្មែរ,គណិតវិទ្យា,រូបវិទ្យា)"
      @update:model-value="updateField('subjectsText', $event)"
      @touch="touch('subjectsText')"
    />

    <CoverTextField
      id="name"
      name="name"
      label="ឈ្មោះ"
      :model-value="model.name"
      :error="errors.name"
      autocomplete="name"
      placeholder="បញ្ចូលឈ្មោះផ្ទាល់ខ្លួន (ឧ. សុខ សុវណ្ណ)"
      @update:model-value="updateField('name', $event)"
      @touch="touch('name')"
    />

    <CoverTextField
      id="year"
      name="year"
      label="ឆ្នាំសិក្សា"
      :model-value="model.year"
      :error="errors.year"
      placeholder="បញ្ចូលឆ្នាំសិក្សា (ឧ. ២០២៥ - ២០២៦)"
      @update:model-value="updateField('year', $event)"
      @touch="touch('year')"
    />

    <CoverDesignControls
      :model-value="model"
      :errors="errors"
      @update:model-value="updateModel"
      @touch="touch"
    />

    <FormActions :exporting="exporting" @clear="emit('clear')" @download="emit('download')" />
  </form>
</template>
