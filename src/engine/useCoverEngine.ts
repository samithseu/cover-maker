import { computed, onScopeDispose, ref } from 'vue';
import { LIMITS } from '../domain/cover/limits';
import type { CoverInput } from '../domain/cover/types';
import { validateCoverInput } from '../domain/cover/validation';
import { PreviewCache, createPreviewCacheKey } from './cache/previewCache';
import { createCoverCompilerClient, type CoverCompilerClient } from './client/workerClient';
import {
  CoverEngineError,
  isCoverEngineError,
  toEngineErrorState,
  type CoverEngineErrorState,
} from './errors';
import type { ProgressStage } from './protocol';
import { renderVectorToSvg, warmRenderer } from './renderer/renderer';

export type { CoverEngineErrorState };

export type EngineStatus = 'idle' | 'loading' | 'compiling' | 'ready' | 'error';

export interface UseCoverEngineOptions {
  client?: CoverCompilerClient;
  debounceMs?: number;
}

export function useCoverEngine(options: UseCoverEngineOptions = {}) {
  const debounceMs = options.debounceMs ?? LIMITS.debounceMs;
  const status = ref<EngineStatus>('idle');
  const error = ref<CoverEngineErrorState | null>(null);
  const progress = ref<ProgressStage | null>(null);
  const previewUrl = ref<string | null>(null);
  const exporting = ref(false);
  const previewCache = new PreviewCache();

  let ownClient: CoverCompilerClient | undefined;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let previewToken = 0;
  let activeExports = 0;
  let disposed = false;

  const getClient = (): CoverCompilerClient => {
    if (options.client) {
      return options.client;
    }
    ownClient ??= createCoverCompilerClient();
    return ownClient;
  };

  const revokePreviewUrl = (): void => {
    if (previewUrl.value) {
      URL.revokeObjectURL(previewUrl.value);
      previewUrl.value = null;
    }
  };

  const clearDebounce = (): void => {
    if (debounceTimer !== undefined) {
      clearTimeout(debounceTimer);
      debounceTimer = undefined;
    }
  };

  const clearOutput = (): void => {
    clearDebounce();
    previewToken += 1;
    revokePreviewUrl();
    previewCache.clear();
    status.value = 'idle';
    error.value = null;
    progress.value = null;
  };

  const runPreview = async (input: CoverInput, token: number): Promise<void> => {
    if (disposed || token !== previewToken) {
      return;
    }
    const cacheKey = createPreviewCacheKey(input);
    try {
      const cachedSvg = cacheKey === null ? undefined : previewCache.get(cacheKey);
      if (cachedSvg !== undefined) {
        const blob = new Blob([cachedSvg], { type: 'image/svg+xml' });
        const nextUrl = URL.createObjectURL(blob);
        revokePreviewUrl();
        previewUrl.value = nextUrl;
        status.value = 'ready';
        progress.value = null;
        error.value = null;
        return;
      }
      // Renderer loading is independent of compilation; start both in parallel.
      void warmRenderer().catch(() => {});
      status.value = 'loading';
      error.value = null;
      progress.value = null;
      const vector = await getClient().preview(input, (stage) => {
        if (token !== previewToken) {
          return;
        }
        progress.value = stage;
        if (stage === 'compile') {
          status.value = 'compiling';
        }
      });
      if (disposed || token !== previewToken) {
        return;
      }
      status.value = 'compiling';
      const svg = await renderVectorToSvg(vector);
      if (disposed || token !== previewToken) {
        return;
      }
      if (cacheKey !== null) {
        previewCache.set(cacheKey, svg);
      }
      const blob = new Blob([svg], { type: 'image/svg+xml' });
      const nextUrl = URL.createObjectURL(blob);
      revokePreviewUrl();
      previewUrl.value = nextUrl;
      status.value = 'ready';
      progress.value = null;
      error.value = null;
    } catch (caught) {
      if (disposed || token !== previewToken) {
        return;
      }
      if (isCoverEngineError(caught) && caught.code === 'STALE') {
        return;
      }
      revokePreviewUrl();
      status.value = 'error';
      progress.value = null;
      error.value = toEngineErrorState(caught);
    }
  };

  const schedulePreview = (input: CoverInput | null): void => {
    if (disposed) {
      return;
    }
    clearDebounce();
    previewToken += 1;
    const token = previewToken;
    if (!input) {
      revokePreviewUrl();
      status.value = 'idle';
      error.value = null;
      progress.value = null;
      return;
    }
    const cacheKey = createPreviewCacheKey(input);
    if (cacheKey !== null && previewCache.get(cacheKey) !== undefined) {
      // Cache hits are safe to apply immediately; keep debounce for real compiles.
      void runPreview(input, token);
      return;
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = undefined;
      void runPreview(input, token);
    }, debounceMs);
  };

  const exportPdf = async (input: CoverInput): Promise<Blob> => {
    if (disposed) {
      throw new CoverEngineError({ code: 'STALE', message: 'Engine disposed.' });
    }
    const validated = validateCoverInput(input);
    if (!validated.ok) {
      const firstError = Object.values(validated.errors).find(Boolean) ?? 'Invalid cover input.';
      error.value = {
        code: 'INVALID_INPUT',
        message: firstError,
      };
      throw new CoverEngineError({ code: 'INVALID_INPUT', message: firstError });
    }
    activeExports += 1;
    exporting.value = true;
    error.value = null;
    try {
      const pdfBytes = await getClient().exportPdf(validated.input);
      if (disposed) {
        throw new CoverEngineError({ code: 'STALE', message: 'Engine disposed.' });
      }
      const buffer = new ArrayBuffer(pdfBytes.byteLength);
      new Uint8Array(buffer).set(pdfBytes);
      return new Blob([buffer], { type: 'application/pdf' });
    } catch (caught) {
      if (!(isCoverEngineError(caught) && caught.code === 'STALE')) {
        error.value = toEngineErrorState(caught);
      }
      throw caught;
    } finally {
      activeExports -= 1;
      exporting.value = activeExports > 0;
    }
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    clearDebounce();
    previewToken += 1;
    revokePreviewUrl();
    previewCache.clear();
    ownClient?.dispose();
    ownClient = undefined;
  };

  onScopeDispose(dispose);

  return {
    status,
    error,
    progress,
    previewUrl,
    exporting,
    isBusy: computed(() => status.value === 'loading' || status.value === 'compiling'),
    schedulePreview,
    exportPdf,
    clearOutput,
    dispose,
  };
}

export type UseCoverEngineReturn = ReturnType<typeof useCoverEngine>;
