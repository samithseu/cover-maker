import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

afterEach(() => {
  vi.doUnmock('@myriaddreamin/typst.ts/renderer');
  vi.doUnmock('../../src/typst/assets');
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
    vi.doMock('../../src/typst/assets', () => ({
      loadRendererWasm: vi.fn(async () => new Response()),
    }));

    const { disposeRenderer, warmRenderer } = await import('../../src/typst/renderer');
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
});
