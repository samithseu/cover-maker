import { effectScope } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { ERROR_MESSAGES, CoverEngineError } from '../../../src/engine/errors';
import type { CoverCompilerClient } from '../../../src/engine/client/workerClient';
import type { CoverInput } from '../../../src/domain/cover/types';
import { useCoverEngine } from '../../../src/engine/useCoverEngine';

const rendererMock = vi.hoisted(() => ({
  warmRenderer: vi.fn(async () => {}),
  renderVectorToSvg: vi.fn(async (vector: Uint8Array) => `<svg data-len="${vector.byteLength}"/>`),
}));

vi.mock('../../../src/engine/renderer/renderer', () => rendererMock);

const baseInput: CoverInput = {
  school: 'School',
  grade: '11J',
  subjects: ['Math', 'Khmer'],
  name: 'Sokha',
  year: '2025',
  frameId: 'frame-1',
  customFrame: null,
  paperSize: 'a5',
  fontSizePt: 20,
  textGapPt: 0,
  textColor: '#000000',
};

const customInput: CoverInput = {
  ...baseInput,
  frameId: 'custom',
  customFrame: {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'frame.png',
    mime: 'image/png',
    bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2]),
    width: 64,
    height: 64,
    sizeBytes: 8,
  },
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createFakeClient() {
  const preview =
    vi.fn<
      (
        input: CoverInput,
        onProgress?: (stage: 'wasm' | 'fonts' | 'frame' | 'compile') => void,
      ) => Promise<Uint8Array>
    >();
  const exportPdf = vi.fn<(input: CoverInput) => Promise<Uint8Array>>();
  const dispose = vi.fn();
  const client: CoverCompilerClient = { preview, exportPdf, dispose };
  return { client, preview, exportPdf, dispose };
}

function createUuidUrls() {
  let next = 1;
  const createObjectURL = vi
    .spyOn(URL, 'createObjectURL')
    .mockImplementation(() => `blob:test/${next++}`);
  const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  return { createObjectURL, revokeObjectURL };
}

function mountEngine(options: Parameters<typeof useCoverEngine>[0]) {
  const scope = effectScope();
  const engine = scope.run(() => useCoverEngine(options));
  if (!engine) {
    throw new Error('engine did not initialize');
  }
  return { scope, engine };
}

beforeEach(() => {
  vi.useFakeTimers();
  rendererMock.warmRenderer.mockClear();
  rendererMock.renderVectorToSvg.mockClear();
  rendererMock.renderVectorToSvg.mockImplementation(
    async (vector: Uint8Array) => `<svg data-len="${vector.byteLength}"/>`,
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useCoverEngine', () => {
  it('debounces previews by 100ms, maps progress, and applies cache hits immediately', async () => {
    const { revokeObjectURL } = createUuidUrls();
    const fake = createFakeClient();
    let progressCallback: ((stage: 'wasm' | 'fonts' | 'frame' | 'compile') => void) | undefined;
    const previewGate = deferred<Uint8Array>();
    fake.preview.mockImplementationOnce(async (_input, onProgress) => {
      progressCallback = onProgress;
      return previewGate.promise;
    });
    const { engine, scope } = mountEngine({ client: fake.client });

    engine.schedulePreview(baseInput);
    expect(fake.preview).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(99);
    expect(fake.preview).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fake.preview).toHaveBeenCalledTimes(1);
    expect(rendererMock.warmRenderer).toHaveBeenCalledTimes(1);
    expect(engine.status.value).toBe('loading');
    expect(engine.isBusy.value).toBe(true);

    progressCallback?.('wasm');
    expect(engine.progress.value).toBe('wasm');
    progressCallback?.('compile');
    expect(engine.progress.value).toBe('compile');
    expect(engine.status.value).toBe('compiling');

    previewGate.resolve(new Uint8Array([1, 2, 3]));
    await vi.waitFor(() => expect(engine.status.value).toBe('ready'));
    expect(rendererMock.renderVectorToSvg).toHaveBeenCalledTimes(1);
    expect(engine.previewUrl.value).toBe('blob:test/1');
    expect(engine.progress.value).toBeNull();
    expect(engine.error.value).toBeNull();
    expect(engine.isBusy.value).toBe(false);

    // Same input hits the cache immediately without a new timer or compile.
    engine.schedulePreview(baseInput);
    expect(fake.preview).toHaveBeenCalledTimes(1);
    expect(rendererMock.renderVectorToSvg).toHaveBeenCalledTimes(1);
    expect(engine.previewUrl.value).toBe('blob:test/2');
    expect(engine.status.value).toBe('ready');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test/1');

    // Variant input debounces again.
    fake.preview.mockResolvedValueOnce(new Uint8Array([4]));
    engine.schedulePreview({ ...baseInput, name: 'Other' });
    expect(fake.preview).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(fake.preview).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(engine.status.value).toBe('ready'));
    expect(engine.previewUrl.value).toBe('blob:test/3');
    scope.stop();
  });

  it('never caches custom frames and clears output state', async () => {
    createUuidUrls();
    const fake = createFakeClient();
    fake.preview.mockResolvedValue(new Uint8Array([1]));
    const { engine } = mountEngine({ client: fake.client });
    engine.schedulePreview(customInput);
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(engine.status.value).toBe('ready'));
    expect(fake.preview).toHaveBeenCalledTimes(1);

    engine.schedulePreview(customInput);
    expect(fake.preview).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(fake.preview).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(engine.status.value).toBe('ready'));

    engine.schedulePreview(null);
    expect(engine.status.value).toBe('idle');
    expect(engine.previewUrl.value).toBeNull();
    expect(engine.error.value).toBeNull();
    expect(engine.progress.value).toBeNull();

    engine.clearOutput();
    expect(engine.status.value).toBe('idle');
  });

  it('ignores stale results and stale errors after newer input supersedes a preview', async () => {
    createUuidUrls();
    const fake = createFakeClient();
    const first = deferred<Uint8Array>();
    const second = deferred<Uint8Array>();
    fake.preview.mockImplementationOnce(() => first.promise);
    fake.preview.mockImplementationOnce(() => second.promise);
    rendererMock.renderVectorToSvg.mockImplementation(async () => '<svg>fresh</svg>');
    const { engine } = mountEngine({ client: fake.client });

    engine.schedulePreview(baseInput);
    await vi.advanceTimersByTimeAsync(100);
    engine.schedulePreview({ ...baseInput, name: 'Second' });
    await vi.advanceTimersByTimeAsync(100);
    expect(fake.preview).toHaveBeenCalledTimes(2);

    first.resolve(new Uint8Array([1]));
    await Promise.resolve();
    expect(rendererMock.renderVectorToSvg).not.toHaveBeenCalled();
    expect(engine.status.value).toBe('loading');

    second.resolve(new Uint8Array([2]));
    await vi.waitFor(() => expect(engine.status.value).toBe('ready'));
    expect(rendererMock.renderVectorToSvg).toHaveBeenCalledTimes(1);
    expect(engine.previewUrl.value).toBe('blob:test/1');
  });

  it('maps engine errors and wraps cache-hit failures in the error state', async () => {
    const { createObjectURL } = createUuidUrls();
    const fake = createFakeClient();
    fake.preview.mockRejectedValueOnce(
      new CoverEngineError({ code: 'TIMEOUT', message: 'timed out', diagnostics: ['line'] }),
    );
    const { engine } = mountEngine({ client: fake.client });

    engine.schedulePreview(baseInput);
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(engine.status.value).toBe('error'));
    expect(engine.error.value).toEqual({
      code: 'TIMEOUT',
      message: ERROR_MESSAGES.TIMEOUT,
      diagnostics: ['line'],
    });
    expect(engine.previewUrl.value).toBeNull();

    fake.preview.mockRejectedValueOnce(new Error('raw failure'));
    engine.schedulePreview({ ...baseInput, name: 'Second' });
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(engine.status.value).toBe('error'));
    expect(engine.error.value).toEqual({
      code: 'COMPILE_FAILED',
      message: ERROR_MESSAGES.COMPILE_FAILED,
    });

    // Populate a cache hit, then make URL creation throw during the cache-hit path.
    fake.preview.mockResolvedValueOnce(new Uint8Array([1]));
    const third = { ...baseInput, name: 'Third' };
    engine.schedulePreview(third);
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(engine.status.value).toBe('ready'));
    createObjectURL.mockImplementationOnce(() => {
      throw new Error('blob URL failed');
    });
    engine.schedulePreview(third);
    await vi.waitFor(() => expect(engine.status.value).toBe('error'));
    expect(engine.error.value).toEqual({
      code: 'COMPILE_FAILED',
      message: ERROR_MESSAGES.COMPILE_FAILED,
    });
  });

  it('validates exports, tracks concurrent exports, and blocks exports after dispose', async () => {
    createUuidUrls();
    const fake = createFakeClient();
    const first = deferred<Uint8Array>();
    const second = deferred<Uint8Array>();
    fake.exportPdf.mockImplementationOnce(() => first.promise);
    fake.exportPdf.mockImplementationOnce(() => second.promise);
    const { engine, scope } = mountEngine({ client: fake.client });

    await expect(engine.exportPdf({ ...baseInput, school: '' })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    expect(engine.error.value?.code).toBe('INVALID_INPUT');
    expect(fake.exportPdf).not.toHaveBeenCalled();
    expect(engine.exporting.value).toBe(false);

    const firstExport = engine.exportPdf(baseInput);
    const secondExport = engine.exportPdf(baseInput);
    expect(engine.exporting.value).toBe(true);
    expect(fake.exportPdf).toHaveBeenCalledTimes(2);
    first.resolve(new Uint8Array([1, 2, 3]));
    const blob = await firstExport;
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBe(3);
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(engine.exporting.value).toBe(true);
    second.resolve(new Uint8Array([4, 5]));
    await expect(secondExport).resolves.toBeInstanceOf(Blob);
    expect(engine.exporting.value).toBe(false);

    engine.dispose();
    await expect(engine.exportPdf(baseInput)).rejects.toMatchObject({ code: 'STALE' });
    expect(fake.exportPdf).toHaveBeenCalledTimes(2);

    // An in-flight export that resolves after dispose is also rejected as stale.
    const late = deferred<Uint8Array>();
    fake.exportPdf.mockImplementationOnce(() => late.promise);
    const { engine: otherEngine } = mountEngine({ client: fake.client });
    const lateExport = otherEngine.exportPdf(baseInput);
    otherEngine.dispose();
    late.resolve(new Uint8Array([6]));
    await expect(lateExport).rejects.toMatchObject({ code: 'STALE' });

    scope.stop();
  });

  it('disposes via effect scope and revokes preview URLs', async () => {
    const { revokeObjectURL } = createUuidUrls();
    const fake = createFakeClient();
    fake.preview.mockResolvedValueOnce(new Uint8Array([1]));
    const { engine, scope } = mountEngine({ client: fake.client });
    engine.schedulePreview(baseInput);
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(engine.status.value).toBe('ready'));
    expect(engine.previewUrl.value).toBe('blob:test/1');
    scope.stop();
    expect(engine.previewUrl.value).toBeNull();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test/1');
  });
});
