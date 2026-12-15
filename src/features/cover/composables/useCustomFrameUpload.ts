import { markRaw, nextTick, ref, watch, type Ref } from 'vue';
import { DEFAULT_FRAME_ID } from '../../../domain/cover/defaults';
import { CUSTOM_FRAME_ID } from '../../../domain/cover/frames';
import type { CoverFormState } from '../../../domain/cover/types';
import { readCustomFrameFile } from '../services/customFrameReader';

export interface UseCustomFrameUploadOptions {
  touch: (field: keyof CoverFormState) => void;
  resetVersion?: Ref<number>;
}

export function useCustomFrameUpload(
  model: Ref<CoverFormState>,
  options: UseCustomFrameUploadOptions,
) {
  const fileInput = ref<HTMLInputElement | null>(null);
  const uploading = ref(false);
  const localUploadError = ref<string | null>(null);
  let uploadGeneration = 0;

  function resetFileInput(): void {
    if (fileInput.value) {
      fileInput.value.value = '';
    }
  }

  function invalidateUpload(): void {
    uploadGeneration += 1;
    uploading.value = false;
    resetFileInput();
  }

  async function handleFileChange(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      input.value = '';
      return;
    }
    const generation = ++uploadGeneration;
    uploading.value = true;
    localUploadError.value = null;
    try {
      const result = await readCustomFrameFile(file);
      if (generation !== uploadGeneration) {
        return;
      }
      if (result.ok) {
        model.value = {
          ...model.value,
          frameId: CUSTOM_FRAME_ID,
          customFrame: markRaw(result.asset),
        };
        options.touch('frameId');
        options.touch('customFrame');
      } else {
        localUploadError.value = result.error;
      }
    } catch {
      if (generation !== uploadGeneration) {
        return;
      }
      localUploadError.value = 'មិនអាចអានឯកសារស៊ុមបានទេ';
    } finally {
      input.value = '';
      if (generation === uploadGeneration) {
        uploading.value = false;
      }
    }
  }

  function removeCustomFrame(): void {
    invalidateUpload();
    localUploadError.value = null;
    model.value = {
      ...model.value,
      frameId: DEFAULT_FRAME_ID,
      customFrame: null,
    };
    options.touch('frameId');
    options.touch('customFrame');
    void nextTick(() => {
      fileInput.value?.focus();
    });
  }

  watch(
    () => model.value.customFrame,
    (asset) => {
      if (!asset) {
        invalidateUpload();
        localUploadError.value = null;
      }
    },
  );

  if (options.resetVersion) {
    watch(
      options.resetVersion,
      () => {
        invalidateUpload();
        localUploadError.value = null;
      },
      { flush: 'sync' },
    );
  }

  return {
    fileInput,
    uploading,
    localUploadError,
    handleFileChange,
    removeCustomFrame,
  };
}
