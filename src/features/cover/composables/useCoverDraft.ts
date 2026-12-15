import { onScopeDispose, ref, watch, type Ref } from 'vue';
import { DEFAULT_DRAFT_DEBOUNCE_MS } from '../../../domain/cover/defaults';
import type { CoverFormState } from '../../../domain/cover/types';
import { clearCoverDraft, saveCoverDraft } from '../services/draftStorage';

export interface UseCoverDraftOptions {
  debounceMs?: number;
  restored?: boolean;
  storage?: Storage;
}

export interface UseCoverDraftReturn {
  restored: Ref<boolean>;
  flushDraft: () => void;
  clearPersistedDraft: () => void;
  dispose: () => void;
}

export function useCoverDraft(
  formState: CoverFormState,
  options: UseCoverDraftOptions = {},
): UseCoverDraftReturn {
  const debounceMs = options.debounceMs ?? DEFAULT_DRAFT_DEBOUNCE_MS;
  const restored = ref(options.restored ?? false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancelTimer(): void {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  }

  function persist(): void {
    cancelTimer();
    saveCoverDraft(formState, options.storage);
  }

  function schedulePersist(): void {
    if (debounceMs <= 0) {
      persist();
      return;
    }
    cancelTimer();
    timer = setTimeout(() => {
      timer = undefined;
      saveCoverDraft(formState, options.storage);
    }, debounceMs);
  }

  function flushDraft(): void {
    persist();
  }

  function clearPersistedDraft(): void {
    cancelTimer();
    clearCoverDraft(options.storage);
    restored.value = false;
  }

  const onPageHide = (): void => {
    persist();
  };

  const onVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      persist();
    }
  };

  const stopWatch = watch(formState, schedulePersist, { deep: true });

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onPageHide);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  let disposed = false;
  function dispose(): void {
    if (disposed) {
      return;
    }
    disposed = true;
    cancelTimer();
    stopWatch();
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', onPageHide);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
  }

  onScopeDispose(dispose);

  return {
    restored,
    flushDraft,
    clearPersistedDraft,
    dispose,
  };
}
