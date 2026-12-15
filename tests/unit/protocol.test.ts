import { describe, expect, it } from 'vite-plus/test';
import type { CoverInput, CustomFrameAsset } from '../../src/cover/types';
import type { WorkerRequest, WorkerResponse } from '../../src/typst/protocol';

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
    expect(cloned.input.fontSizePt).toBe(28);
    expect(cloned.input.textGapPt).toBe(6);
    expect(cloned.input.textColor).toBe('#123456');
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
