import { describe, expect, it } from 'vite-plus/test';
import {
  CoverEngineError,
  ERROR_MESSAGES,
  isCoverEngineError,
  toEngineErrorState,
} from '../../../src/engine/errors';

describe('engine errors', () => {
  it('maps every error code to its localized Khmer message', () => {
    for (const code of Object.keys(ERROR_MESSAGES) as Array<keyof typeof ERROR_MESSAGES>) {
      const error = new CoverEngineError({ code, message: 'raw', diagnostics: ['d'] });
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe('CoverEngineError');
      expect(error.code).toBe(code);
      expect(error.message).toBe('raw');
      expect(error.diagnostics).toEqual(['d']);
      expect(isCoverEngineError(error)).toBe(true);
      expect(toEngineErrorState(error)).toEqual({
        code,
        message: ERROR_MESSAGES[code],
        diagnostics: ['d'],
      });
    }
  });

  it('maps unknown errors to COMPILE_FAILED', () => {
    expect(toEngineErrorState(new Error('boom'))).toEqual({
      code: 'COMPILE_FAILED',
      message: ERROR_MESSAGES.COMPILE_FAILED,
    });
    expect(toEngineErrorState('nope')).toEqual({
      code: 'COMPILE_FAILED',
      message: ERROR_MESSAGES.COMPILE_FAILED,
    });
    expect(isCoverEngineError(new Error('boom'))).toBe(false);
  });

  it('keeps the exact localized error copy', () => {
    expect(ERROR_MESSAGES).toEqual({
      INVALID_INPUT: 'ទិន្នន័យមិនត្រឹមត្រូវ។ សូមពិនិត្យព័ត៌មានដែលបានបញ្ចូល។',
      ENGINE_LOAD_FAILED: 'មិនអាចផ្ទុកម៉ាស៊ីន Typst បានទេ។ សូមព្យាយាមម្ដងទៀត។',
      COMPILE_FAILED: 'មិនអាចបង្កើតគម្របបានទេ។ សូមពិនិត្យទិន្នន័យរបស់អ្នក។',
      TIMEOUT: 'ម៉ាស៊ីន Typst ចំណាយពេលយូរពេក។ សូមព្យាយាមម្ដងទៀត។',
      UNSUPPORTED: 'កម្មវិធីរុករករបស់អ្នកមិនគាំទ្រ WebAssembly ទេ។',
      STALE: 'សំណើចាស់ត្រូវបានបោះបង់។',
    });
  });
});
