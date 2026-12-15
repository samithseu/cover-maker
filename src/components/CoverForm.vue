<script setup lang="ts">
import logoUrl from '../assets/cover-maker-logo-header.png?url';
import CoverDesignControls from './CoverDesignControls.vue';
import type { CoverFormState, FieldErrors } from '../cover/types';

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

function inputValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
}

function updateField<K extends keyof CoverFormState>(field: K, value: CoverFormState[K]): void {
  model.value = { ...model.value, [field]: value };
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
    <header class="input-header">
      <h1 id="app-title">កម្មវិធីធ្វើក្របសៀវភៅសរសេរ</h1>
      <img
        :src="logoUrl"
        class="header-icon"
        alt=""
        aria-hidden="true"
        decoding="async"
        draggable="false"
        width="40"
        height="40"
      />
    </header>

    <div class="input-group">
      <label for="school">សាលារៀន</label>
      <input
        id="school"
        name="school"
        type="text"
        autocomplete="organization"
        required
        aria-required="true"
        placeholder="បញ្ចូលឈ្មោះសាលា (ឧ. វិទ្យាល័យកំពង់ស្ពឺ)"
        :value="model.school"
        :aria-invalid="errors.school ? 'true' : 'false'"
        :aria-describedby="errors.school ? 'school-error' : undefined"
        @input="updateField('school', inputValue($event))"
        @blur="touch('school')"
      />
      <p v-if="errors.school" id="school-error" class="field-error" role="alert" aria-atomic="true">
        {{ errors.school }}
      </p>
    </div>

    <div class="input-group">
      <label for="grade">ថ្នាក់</label>
      <input
        id="grade"
        name="grade"
        type="text"
        required
        aria-required="true"
        placeholder="បញ្ចូលឈ្មោះថ្នាក់ (ឧ. 11J)"
        :value="model.grade"
        :aria-invalid="errors.grade ? 'true' : 'false'"
        :aria-describedby="errors.grade ? 'grade-error' : undefined"
        @input="updateField('grade', inputValue($event))"
        @blur="touch('grade')"
      />
      <p v-if="errors.grade" id="grade-error" class="field-error" role="alert" aria-atomic="true">
        {{ errors.grade }}
      </p>
    </div>

    <div class="input-group">
      <label for="book">មុខវិជ្ជា</label>
      <textarea
        id="book"
        name="book"
        required
        aria-required="true"
        placeholder="បញ្ចូលមុខវិជ្ជា (ឧ. ភាសាខ្មែរ,គណិតវិទ្យា,រូបវិទ្យា)"
        :value="model.subjectsText"
        :aria-invalid="errors.subjects ? 'true' : 'false'"
        :aria-describedby="errors.subjects ? 'book-error' : undefined"
        @input="updateField('subjectsText', inputValue($event))"
        @blur="touch('subjectsText')"
      />
      <p v-if="errors.subjects" id="book-error" class="field-error" role="alert" aria-atomic="true">
        {{ errors.subjects }}
      </p>
    </div>

    <div class="input-group">
      <label for="name">ឈ្មោះ</label>
      <input
        id="name"
        name="name"
        type="text"
        autocomplete="name"
        required
        aria-required="true"
        placeholder="បញ្ចូលឈ្មោះផ្ទាល់ខ្លួន (ឧ. សុខ សុវណ្ណ)"
        :value="model.name"
        :aria-invalid="errors.name ? 'true' : 'false'"
        :aria-describedby="errors.name ? 'name-error' : undefined"
        @input="updateField('name', inputValue($event))"
        @blur="touch('name')"
      />
      <p v-if="errors.name" id="name-error" class="field-error" role="alert" aria-atomic="true">
        {{ errors.name }}
      </p>
    </div>

    <div class="input-group">
      <label for="year">ឆ្នាំសិក្សា</label>
      <input
        id="year"
        name="year"
        type="text"
        required
        aria-required="true"
        placeholder="បញ្ចូលឆ្នាំសិក្សា (ឧ. ២០២៥ - ២០២៦)"
        :value="model.year"
        :aria-invalid="errors.year ? 'true' : 'false'"
        :aria-describedby="errors.year ? 'year-error' : undefined"
        @input="updateField('year', inputValue($event))"
        @blur="touch('year')"
      />
      <p v-if="errors.year" id="year-error" class="field-error" role="alert" aria-atomic="true">
        {{ errors.year }}
      </p>
    </div>

    <CoverDesignControls v-model="model" :errors="errors" @touch="touch" />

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
  </form>
</template>
