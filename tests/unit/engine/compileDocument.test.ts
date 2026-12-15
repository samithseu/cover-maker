import { CompileFormatEnum } from '@myriaddreamin/typst.ts/compiler';
import { describe, expect, it, vi } from 'vite-plus/test';
import type { CoverInput } from '../../../src/domain/cover/types';
import type { ProgressStage, WorkerResponse } from '../../../src/engine/protocol';
import {
  createCompileDocumentProcessor,
  extractDiagnostics,
  type CompileJob,
  type WorkerScope,
} from '../../../src/engine/worker/compileDocument';
import {
  WorkerEngineError,
  type CompilerRuntime,
  type RuntimeCompiler,
} from '../../../src/engine/worker/compilerRuntime';

const input: CoverInput = {
  school: 'School',
  grade: '11J',
  subjects: ['Math'],
  name: 'Sokha',
  year: '2025',
  frameId: 'frame-1',
  customFrame: null,
  paperSize: 'a5',
  fontSizePt: 20,
  textGapPt: 0,
  textColor: '#000000',
};

const customBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);

function createHarness(
  options: {
    initialized?: boolean;
    compileResult?: { result?: Uint8Array; diagnostics?: unknown };
    compileError?: unknown;
    mapShadowError?: unknown;
    isLatest?: boolean;
  } = {},
) {
  const messages: Array<{ message: WorkerResponse; transfer?: Transferable[] }> = [];
  const scope: WorkerScope = {
    postMessage(message, transfer) {
      messages.push({ message, transfer });
    },
  };
  const compile = vi.fn(async (_params: Record<string, unknown>) => {
    if (options.compileError !== undefined) {
      throw options.compileError;
    }
    return options.compileResult ?? { result: new Uint8Array([7, 8, 9]) };
  });
  const mapShadow = vi.fn(() => {
    if (options.mapShadowError !== undefined) {
      throw options.mapShadowError;
    }
  });
  const compiler: RuntimeCompiler = {
    init: vi.fn(async () => {}),
    addSource: vi.fn(),
    mapShadow,
    compile,
  };
  const runtime: Pick<CompilerRuntime, 'initialize' | 'isInitialized'> = {
    initialize: vi.fn(async () => compiler),
    isInitialized: vi.fn(() => options.initialized ?? true),
  };
  const loadFrameBuffer = vi.fn(async () => new Uint8Array([1, 2, 3]));
  const processor = createCompileDocumentProcessor({
    scope,
    runtime,
    isLatestPreview: () => options.isLatest ?? true,
    loadFrameBuffer,
  });
  return { messages, scope, compile, mapShadow, compiler, runtime, loadFrameBuffer, processor };
}

function previewJob(overrides: Partial<CompileJob> = {}): CompileJob {
  return { id: 1, type: 'compile-preview', input, ...overrides };
}

describe('compile document processor', () => {
  it('compiles built-in frames with cold progress stages, virtual paths, and transferred preview buffer', async () => {
    const harness = createHarness({
      initialized: false,
      compileResult: { result: new Uint8Array([9, 8, 7]) },
    });
    await harness.processor(previewJob());

    expect(harness.runtime.initialize).toHaveBeenCalledTimes(1);
    expect(harness.loadFrameBuffer).toHaveBeenCalledWith('frame-1');
    expect(harness.mapShadow).toHaveBeenCalledWith(
      '/assets/frames/frame-1.svg',
      expect.any(Uint8Array),
    );
    const compileParams = harness.compile.mock.calls[0]?.[0];
    expect(compileParams).toMatchObject({
      mainFilePath: '/main.typ',
      format: CompileFormatEnum.vector,
      diagnostics: 'full',
      inputs: { cover: expect.any(String) },
    });
    const stages = harness.messages.flatMap(({ message }) =>
      message.type === 'progress' ? [message.stage as ProgressStage] : [],
    );
    expect(stages).toEqual(['wasm', 'fonts', 'frame', 'compile']);
    const artifact = harness.messages.at(-1);
    expect(artifact?.message.type).toBe('preview');
    if (artifact?.message.type === 'preview') {
      expect(Array.from(new Uint8Array(artifact.message.vector))).toEqual([9, 8, 7]);
      expect(artifact.transfer).toEqual([artifact.message.vector]);
    }
  });

  it('skips cold init progress once initialized and compiles PDFs with pdf format', async () => {
    const harness = createHarness({
      initialized: true,
      compileResult: { result: new Uint8Array([4, 5]) },
    });
    await harness.processor({ id: 2, type: 'compile-pdf', input });

    const stages = harness.messages.flatMap(({ message }) =>
      message.type === 'progress' ? [message.stage as ProgressStage] : [],
    );
    expect(stages).toEqual(['frame', 'compile']);
    expect(harness.compile.mock.calls[0]?.[0]).toMatchObject({ format: CompileFormatEnum.pdf });
    const artifact = harness.messages.at(-1);
    expect(artifact?.message.type).toBe('pdf');
    if (artifact?.message.type === 'pdf') {
      expect(Array.from(new Uint8Array(artifact.message.pdf))).toEqual([4, 5]);
      expect(artifact.transfer).toEqual([artifact.message.pdf]);
    }
  });

  it('maps custom frames without loading cached frame assets or detaching bytes', async () => {
    const harness = createHarness({ initialized: true });
    const customInput: CoverInput = {
      ...input,
      frameId: 'custom',
      customFrame: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'frame.png',
        mime: 'image/png',
        bytes: customBytes,
        width: 64,
        height: 64,
        sizeBytes: customBytes.byteLength,
      },
    };
    await harness.processor(previewJob({ input: customInput }));
    expect(harness.loadFrameBuffer).not.toHaveBeenCalled();
    expect(harness.mapShadow).toHaveBeenCalledWith('/assets/frames/custom-frame.png', customBytes);
    expect(customBytes.byteLength).toBe(10);
  });

  it('discards stale previews after initialization and after compilation', async () => {
    const staleAfterInit = createHarness({ initialized: false, isLatest: false });
    await staleAfterInit.processor(previewJob());
    expect(staleAfterInit.compile).not.toHaveBeenCalled();
    expect(staleAfterInit.messages.map(({ message }) => message.type)).toEqual([
      'progress',
      'progress',
    ]);

    let latest = true;
    const messages: WorkerResponse[] = [];
    const harness = createHarness({ initialized: true });
    harness.compile.mockImplementationOnce(async () => {
      latest = false;
      return { result: new Uint8Array([1]) };
    });
    const processor = createCompileDocumentProcessor({
      scope: { postMessage: (message) => messages.push(message) },
      runtime: harness.runtime,
      isLatestPreview: () => latest,
      loadFrameBuffer: harness.loadFrameBuffer,
    });
    await processor(previewJob());
    expect(messages.some((message) => message.type === 'preview')).toBe(false);
  });

  it('sends diagnostics errors when compilation fails', async () => {
    const harness = createHarness({
      compileResult: {
        diagnostics: [
          'first',
          { message: 'second' },
          { message: 42 },
          { other: true },
          null,
          'x'.repeat(600),
        ],
      },
    });
    await harness.processor(previewJob());
    const errorMessage = harness.messages.at(-1)?.message;
    expect(errorMessage?.type).toBe('error');
    if (errorMessage?.type === 'error') {
      expect(errorMessage.error).toEqual({
        code: 'COMPILE_FAILED',
        message: 'Typst failed to compile the cover document.',
        diagnostics: ['first', 'second', 'x'.repeat(500)],
      });
    }
    expect(extractDiagnostics('nope')).toBeUndefined();
    expect(extractDiagnostics([])).toBeUndefined();
  });

  it('reports worker and unexpected errors without throwing', async () => {
    const harness = createHarness({ compileError: new Error('boom') });
    await harness.processor(previewJob());
    expect(harness.messages.at(-1)?.message).toEqual({
      id: 1,
      type: 'error',
      error: { code: 'COMPILE_FAILED', message: 'boom' },
    });

    const workerError = createHarness({
      compileError: new WorkerEngineError('ENGINE_LOAD_FAILED', 'load failed', ['detail']),
    });
    await workerError.processor(previewJob());
    expect(workerError.messages.at(-1)?.message).toEqual({
      id: 1,
      type: 'error',
      error: {
        code: 'ENGINE_LOAD_FAILED',
        message: 'load failed',
        diagnostics: ['detail'],
      },
    });

    const missingCustom = createHarness();
    await missingCustom.processor(
      previewJob({ input: { ...input, frameId: 'custom', customFrame: null } }),
    );
    expect(missingCustom.messages.at(-1)?.message).toEqual({
      id: 1,
      type: 'error',
      error: { code: 'INVALID_INPUT', message: 'Custom frame asset is missing.' },
    });
  });
});
