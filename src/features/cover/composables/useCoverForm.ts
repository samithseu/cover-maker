import { computed, nextTick, reactive, ref, type InjectionKey, type Ref } from 'vue';
import { emptyFormState } from '../../../domain/cover/defaults';
import type { CoverFormState, FieldErrors } from '../../../domain/cover/types';
import { validateCoverForm } from '../../../domain/cover/validation';
import { FIELD_META } from '../model/fieldMeta';

export const COVER_FORM_RESET_KEY: InjectionKey<Ref<number>> = Symbol();

export interface UseCoverFormOptions {
  clearPersistedDraft: () => void;
  clearOutput: () => void;
}

export function useCoverForm(formState: CoverFormState, options: UseCoverFormOptions) {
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
  const resetVersion = ref(0);
  const validation = computed(() => validateCoverForm(formState));

  const visibleErrors = computed<FieldErrors>(() => {
    if (validation.value.ok) {
      return {};
    }
    const result: FieldErrors = {};
    const source = validation.value.errors;
    for (const [stateKey, errorKey] of FIELD_META) {
      if ((touched[stateKey] || submitAttempted.value) && source[errorKey]) {
        result[errorKey] = source[errorKey];
      }
    }
    return result;
  });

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

  function markAllTouched(): void {
    for (const key of Object.keys(touched) as Array<keyof CoverFormState>) {
      touched[key] = true;
    }
  }

  function handleClear(): void {
    options.clearPersistedDraft();
    Object.assign(formState, emptyFormState());
    for (const key of Object.keys(touched) as Array<keyof CoverFormState>) {
      touched[key] = false;
    }
    submitAttempted.value = false;
    options.clearOutput();
    resetVersion.value += 1;
  }

  async function focusFirstInvalidField(): Promise<void> {
    await nextTick();
    const result = validation.value;
    if (result.ok) {
      return;
    }
    const first = FIELD_META.find(([, errorKey]) => result.errors[errorKey]);
    if (!first) {
      return;
    }
    const element = document.getElementById(first[2]);
    if (element instanceof HTMLElement) {
      element.focus();
    }
  }

  return {
    validation,
    visibleErrors,
    submitAttempted,
    resetVersion,
    handleFormUpdate,
    handleTouch,
    handleClear,
    markAllTouched,
    focusFirstInvalidField,
  };
}
