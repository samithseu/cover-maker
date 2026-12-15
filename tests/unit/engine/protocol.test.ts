import { describe, expect, it } from 'vite-plus/test';
import {
  isCompileTarget,
  isEngineError,
  isEngineErrorCode,
  isProgressStage,
  isWorkerRequest,
  isWorkerResponse,
} from '../../../src/engine/protocolGuards';
import type { CoverInput, CustomFrameAsset } from '../../../src/domain/cover/types';
import type { WorkerRequest, WorkerResponse } from '../../../src/engine/protocol';

const input: CoverInput = {
  school: 'School',
  grade: '11J',
  subjects: ['Math'],
  name: 'Sokha',
  year: '2025 - 2026',
  frameId: 'frame-1',
  customFrame: null,
  paperSize: 'a5',
  fontSizePt: 20,
  textGapPt: 0,
  textColor: '#000000',
};

const customFrame: CustomFrameAsset = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'frame.png',
  mime: 'image/png',
  bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 8, 9]),
  width: 100,
  height: 100,
  sizeBytes: 11,
};

describe('worker protocol', () => {
  it('round-trips typed request messages', () => {
    const request: WorkerRequest = { id: 1, type: 'compile-preview', input };
    expect(JSON.parse(JSON.stringify(request))).toEqual(request);
    const pdfRequest: WorkerRequest = { id: 2, type: 'compile-pdf', input };
    expect(pdfRequest.type).toBe('compile-pdf');
  });

  it('round-trips style fields and custom frame bytes without detaching input', () => {
    const customInput: CoverInput = {
      ...input,
      frameId: 'custom',
      customFrame,
      paperSize: 'b5',
      fontSizePt: 28,
      textGapPt: 6,
      textColor: '#123456',
    };
    const request: WorkerRequest = { id: 3, type: 'compile-preview', input: customInput };
    const cloned = structuredClone(request);
    expect(cloned).toEqual(request);
    expect(cloned.input.paperSize).toBe('b5');
    expect(cloned.input.school).toBe('School');
    expect(cloned.input.customFrame?.bytes.byteLength).toBe(11);
    expect(customFrame.bytes.byteLength).toBe(11);
    expect(Array.from(customFrame.bytes)).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 8, 9,
    ]);
  });

  it('round-trips typed response messages with ArrayBuffers', () => {
    const preview: WorkerResponse = { id: 1, type: 'preview', vector: new ArrayBuffer(4) };
    const cloned = structuredClone(preview);
    expect(cloned.type).toBe('preview');
    if (cloned.type === 'preview') {
      expect(cloned.vector.byteLength).toBe(4);
    }
    const error: WorkerResponse = {
      id: 2,
      type: 'error',
      error: { code: 'TIMEOUT', message: 'Timed out' },
    };
    expect(error.type).toBe('error');
  });
});

describe('protocol runtime guards', () => {
  it('guards error codes, progress stages, and compile targets', () => {
    for (const code of [
      'INVALID_INPUT',
      'ENGINE_LOAD_FAILED',
      'COMPILE_FAILED',
      'TIMEOUT',
      'UNSUPPORTED',
      'STALE',
    ]) {
      expect(isEngineErrorCode(code)).toBe(true);
    }
    expect(isEngineErrorCode('UNKNOWN')).toBe(false);
    expect(isEngineErrorCode(1)).toBe(false);
    for (const stage of ['wasm', 'fonts', 'frame', 'compile']) {
      expect(isProgressStage(stage)).toBe(true);
    }
    expect(isProgressStage('compile-pdf')).toBe(false);
    expect(isCompileTarget('preview')).toBe(true);
    expect(isCompileTarget('pdf')).toBe(true);
    expect(isCompileTarget('both')).toBe(false);
  });

  it('guards engine errors', () => {
    expect(isEngineError({ code: 'COMPILE_FAILED', message: 'boom' })).toBe(true);
    expect(
      isEngineError({ code: 'COMPILE_FAILED', message: 'boom', diagnostics: ['line 1'] }),
    ).toBe(true);
    expect(isEngineError({ code: 'COMPILE_FAILED', message: 'boom', diagnostics: [1] })).toBe(
      false,
    );
    expect(isEngineError({ code: 'NOPE', message: 'boom' })).toBe(false);
    expect(isEngineError({ code: 'TIMEOUT' })).toBe(false);
    expect(isEngineError(null)).toBe(false);
    expect(isEngineError([])).toBe(false);
  });

  it('guards worker requests', () => {
    expect(isWorkerRequest({ id: 1, type: 'compile-preview', input })).toBe(true);
    expect(isWorkerRequest({ id: 2, type: 'compile-pdf', input })).toBe(true);
    expect(isWorkerRequest({ id: '1', type: 'compile-preview', input })).toBe(false);
    expect(isWorkerRequest({ id: Number.NaN, type: 'compile-preview', input })).toBe(false);
    expect(isWorkerRequest({ id: 1, type: 'compile', input })).toBe(false);
    expect(isWorkerRequest({ id: 1, type: 'compile-preview' })).toBe(false);
    expect(isWorkerRequest(null)).toBe(false);
    expect(isWorkerRequest([])).toBe(false);
  });

  it('guards worker responses exhaustively', () => {
    expect(isWorkerResponse({ id: 1, type: 'progress', stage: 'compile' })).toBe(true);
    expect(isWorkerResponse({ id: 1, type: 'progress', stage: 'nope' })).toBe(false);
    expect(isWorkerResponse({ id: 1, type: 'preview', vector: new ArrayBuffer(1) })).toBe(true);
    expect(isWorkerResponse({ id: 1, type: 'preview', vector: new Uint8Array(1) })).toBe(false);
    expect(isWorkerResponse({ id: 1, type: 'pdf', pdf: new ArrayBuffer(1) })).toBe(true);
    expect(isWorkerResponse({ id: 1, type: 'pdf' })).toBe(false);
    expect(
      isWorkerResponse({
        id: 1,
        type: 'error',
        error: { code: 'COMPILE_FAILED', message: 'boom' },
      }),
    ).toBe(true);
    expect(isWorkerResponse({ id: 1, type: 'error', error: { code: 'BAD', message: 'x' } })).toBe(
      false,
    );
    expect(isWorkerResponse({ id: 1, type: 'unknown' })).toBe(false);
    expect(isWorkerResponse({ id: Number.NaN, type: 'progress', stage: 'wasm' })).toBe(false);
    expect(isWorkerResponse(null)).toBe(false);
  });
});
