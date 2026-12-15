import type {
  CompileTarget,
  EngineError,
  EngineErrorCode,
  ProgressStage,
  WorkerRequest,
  WorkerResponse,
} from './protocol';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isRequestId(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isEngineErrorCode(value: unknown): value is EngineErrorCode {
  return (
    value === 'INVALID_INPUT' ||
    value === 'ENGINE_LOAD_FAILED' ||
    value === 'COMPILE_FAILED' ||
    value === 'TIMEOUT' ||
    value === 'UNSUPPORTED' ||
    value === 'STALE'
  );
}

export function isProgressStage(value: unknown): value is ProgressStage {
  return value === 'wasm' || value === 'fonts' || value === 'frame' || value === 'compile';
}

export function isCompileTarget(value: unknown): value is CompileTarget {
  return value === 'preview' || value === 'pdf';
}

export function isEngineError(value: unknown): value is EngineError {
  if (!isRecord(value)) {
    return false;
  }
  if (!isEngineErrorCode(value.code) || typeof value.message !== 'string') {
    return false;
  }
  if (
    value.diagnostics !== undefined &&
    (!Array.isArray(value.diagnostics) ||
      !value.diagnostics.every((entry) => typeof entry === 'string'))
  ) {
    return false;
  }
  return true;
}

export function isWorkerRequest(value: unknown): value is WorkerRequest {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isRequestId(value.id) &&
    (value.type === 'compile-preview' || value.type === 'compile-pdf') &&
    value.input !== undefined
  );
}

export function isWorkerResponse(value: unknown): value is WorkerResponse {
  if (!isRecord(value) || !isRequestId(value.id)) {
    return false;
  }
  switch (value.type) {
    case 'progress':
      return isProgressStage(value.stage);
    case 'preview':
      return value.vector instanceof ArrayBuffer;
    case 'pdf':
      return value.pdf instanceof ArrayBuffer;
    case 'error':
      return isEngineError(value.error);
    default:
      return false;
  }
}
