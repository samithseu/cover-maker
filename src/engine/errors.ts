import type { EngineError, EngineErrorCode } from './protocol';

export interface CoverEngineErrorState {
  code: EngineErrorCode;
  message: string;
  diagnostics?: string[];
}

export const ERROR_MESSAGES: Record<EngineErrorCode, string> = {
  INVALID_INPUT: 'ទិន្នន័យមិនត្រឹមត្រូវ។ សូមពិនិត្យព័ត៌មានដែលបានបញ្ចូល។',
  ENGINE_LOAD_FAILED: 'មិនអាចផ្ទុកម៉ាស៊ីន Typst បានទេ។ សូមព្យាយាមម្ដងទៀត។',
  COMPILE_FAILED: 'មិនអាចបង្កើតគម្របបានទេ។ សូមពិនិត្យទិន្នន័យរបស់អ្នក។',
  TIMEOUT: 'ម៉ាស៊ីន Typst ចំណាយពេលយូរពេក។ សូមព្យាយាមម្ដងទៀត។',
  UNSUPPORTED: 'កម្មវិធីរុករករបស់អ្នកមិនគាំទ្រ WebAssembly ទេ។',
  STALE: 'សំណើចាស់ត្រូវបានបោះបង់។',
};

export class CoverEngineError extends Error {
  readonly code: EngineErrorCode;
  readonly diagnostics?: string[];

  constructor(error: EngineError) {
    super(error.message);
    this.name = 'CoverEngineError';
    this.code = error.code;
    this.diagnostics = error.diagnostics;
  }
}

export function toEngineErrorState(error: unknown): CoverEngineErrorState {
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

export function isCoverEngineError(error: unknown): error is CoverEngineError {
  return error instanceof CoverEngineError;
}
