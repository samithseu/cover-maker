import { computed, onScopeDispose, ref } from 'vue';
import { PreviewCache, createPreviewCacheKey } from '../cover/previewCache';
import { LIMITS, validateCoverInput } from '../cover/validation';
import type { CoverInput } from '../cover/types';
import type { EngineErrorCode, ProgressStage } from '../typst/protocol';
import { renderVectorToSvg, warmRenderer } from '../typst/renderer';
import {
  CoverEngineError,
  createCoverCompilerClient,
  type CoverCompilerClient,
} from '../typst/workerClient';

export type EngineStatus = 'idle' | 'loading' | 'compiling' | 'ready' | 'error';

export interface CoverEngineErrorState {
  code: EngineErrorCode;
  message: string;
  diagnostics?: string[];
}

const ERROR_MESSAGES: Record<EngineErrorCode, string> = {
  INVALID_INPUT: 'ទិន្នន័យមិនត្រឹមត្រូវ។ សូមពិនិត្យព័ត៌មានដែលបានបញ្ចូល។',
  ENGINE_LOAD_FAILED: 'មិនអាចផ្ទុកម៉ាស៊ីន Typst បានទេ។ សូមព្យាយាមម្ដងទៀត។',
  COMPILE_FAILED: 'មិនអាចបង្កើតគម្របបានទេ។ សូមពិនិត្យទិន្នន័យរបស់អ្នក។',
  TIMEOUT: 'ម៉ាស៊ីន Typst ចំណាយពេលយូរពេក។ សូមព្យាយាមម្ដងទៀត។',
  UNSUPPORTED: 'កម្មវិធីរុករករបស់អ្នកមិនគាំទ្រ WebAssembly ទេ។',
  STALE: 'សំណើចាស់ត្រូវបានបោះបង់។',
};

function toEngineErrorState(error: unknown): CoverEngineErrorState {
  if (error instanceof CoverEngineError) {
    return {
      code: error.code,
      message: ERROR_MESSAGES[error.code],
      diagnostics: error.diagnostics,
    };
  }
  return {
    code: 'COMPILE_FAILED',
    message: ERROR_MESSAGES.COMPILE_FAILED,
  };
}

function isCoverEngineError(error: unknown): error is CoverEngineError {
  return error instanceof CoverEngineError;
}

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
    try {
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
    const validated = validateCoverInput(input);
    if (!validated.ok) {
      const firstError = Object.values(validated.errors).find(Boolean) ?? 'Invalid cover input.';
      error.value = {
        code: 'INVALID_INPUT',
        message: firstError,
      };
      throw new CoverEngineError({ code: 'INVALID_INPUT', message: firstError });
    }
    exporting.value = true;
    error.value = null;
    try {
      const pdfBytes = await getClient().exportPdf(validated.input);
      const buffer = new ArrayBuffer(pdfBytes.byteLength);
      new Uint8Array(buffer).set(pdfBytes);
      return new Blob([buffer], { type: 'application/pdf' });
    } catch (caught) {
      if (!(isCoverEngineError(caught) && caught.code === 'STALE')) {
        error.value = toEngineErrorState(caught);
      }
      throw caught;
    } finally {
      exporting.value = false;
    }
  };

  const dispose = (): void => {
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
