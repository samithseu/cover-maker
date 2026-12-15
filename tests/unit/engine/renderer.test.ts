import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

afterEach(() => {
  vi.doUnmock('@myriaddreamin/typst.ts/renderer');
  vi.doUnmock('../../../src/engine/assets/loaders');
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('Typst renderer warmup', () => {
  it('shares one in-flight initialization and retries cleanly after failure', async () => {
    let resolveInit: (() => void) | undefined;
    const init = vi.fn<() => Promise<void>>();
    init.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveInit = resolve;
        }),
    );
    const createTypstRenderer = vi.fn(() => ({ init }));
    vi.doMock('@myriaddreamin/typst.ts/renderer', () => ({ createTypstRenderer }));
    vi.doMock('../../../src/engine/assets/loaders', () => ({
      loadRendererWasm: vi.fn(async () => new Response()),
    }));

    const { disposeRenderer, warmRenderer } = await import('../../../src/engine/renderer/renderer');
    const first = warmRenderer();
    const second = warmRenderer();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(createTypstRenderer).toHaveBeenCalledTimes(1);
    expect(init).toHaveBeenCalledTimes(1);

    resolveInit?.();
    await expect(Promise.all([first, second])).resolves.toEqual([undefined, undefined]);

    disposeRenderer();
    init.mockRejectedValueOnce(new Error('renderer init failed'));
    await expect(warmRenderer()).rejects.toThrow('renderer init failed');

    init.mockResolvedValueOnce(undefined);
    await expect(warmRenderer()).resolves.toBeUndefined();
    expect(createTypstRenderer).toHaveBeenCalledTimes(3);
  });

  it('keeps a new renderer initialization alive when a disposed generation rejects late', async () => {
    const initCalls: Array<{ resolve: () => void; reject: (error: unknown) => void }> = [];
    const createTypstRenderer = vi.fn(() => ({
      init: vi.fn(
        () =>
          new Promise<void>((resolve, reject) => {
            initCalls.push({ resolve, reject });
          }),
      ),
    }));
    vi.doMock('@myriaddreamin/typst.ts/renderer', () => ({ createTypstRenderer }));
    vi.doMock('../../../src/engine/assets/loaders', () => ({
      loadRendererWasm: vi.fn(async () => new Response()),
    }));

    const { disposeRenderer, warmRenderer } = await import('../../../src/engine/renderer/renderer');
    const first = warmRenderer();
    await vi.waitFor(() => expect(initCalls).toHaveLength(1));

    disposeRenderer();
    const second = warmRenderer();
    await vi.waitFor(() => expect(initCalls).toHaveLength(2));

    initCalls[0]?.reject(new Error('stale failure'));
    await expect(first).rejects.toThrow('stale failure');

    initCalls[1]?.resolve();
    await expect(second).resolves.toBeUndefined();
    await expect(warmRenderer()).resolves.toBeUndefined();
    expect(createTypstRenderer).toHaveBeenCalledTimes(2);
  });
});
