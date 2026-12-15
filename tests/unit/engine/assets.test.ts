import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

interface MockCache {
  match: ReturnType<typeof vi.fn>;
  put: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
  keys: ReturnType<typeof vi.fn>;
}

function createCacheStorage() {
  const entries = new Map<string, Response>();
  const cache: MockCache = {
    match: vi.fn(async (request: string) => entries.get(request)?.clone()),
    put: vi.fn(async (request: string, response: Response) => {
      entries.set(request, response.clone());
    }),
    delete: vi.fn(async (request: string) => entries.delete(request)),
    keys: vi.fn(async () => [...entries.keys()].map((url) => ({ url }) as Request)),
  };
  const deletedCaches: string[] = [];
  const storage = {
    open: vi.fn(async () => cache),
    keys: vi.fn(async () => ['cover-maker-typst-v0', 'cover-maker-typst-v1', 'unrelated']),
    delete: vi.fn(async (name: string) => {
      deletedCaches.push(name);
      return true;
    }),
  };
  return { entries, cache, storage, deletedCaches };
}

function jsonResponseForFetch() {
  return vi.fn(async () => new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('asset loader and Cache Storage', () => {
  it('fetches fonts, purges stale caches, and serves repeats from Cache Storage', async () => {
    const { storage, deletedCaches } = createCacheStorage();
    const fetchMock = jsonResponseForFetch();
    vi.stubGlobal('caches', storage);
    vi.stubGlobal('fetch', fetchMock);

    const first = await import('../../../src/engine/assets/loaders');
    const buffers = await first.loadFontBuffers();
    expect(buffers).toHaveLength(3);
    expect(buffers.every((buffer) => buffer.byteLength === 4)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(storage.open).toHaveBeenCalledWith('cover-maker-typst-v1');
    expect(deletedCaches).toEqual(['cover-maker-typst-v0']);
    expect(storage.delete).not.toHaveBeenCalledWith('unrelated');

    vi.resetModules();
    const second = await import('../../../src/engine/assets/loaders');
    const cached = await second.loadFontBuffers();
    expect(cached).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('clears a rejected font promise so a later retry succeeds', async () => {
    const { storage } = createCacheStorage();
    let online = false;
    const fetchMock = vi.fn(async () => {
      if (!online) {
        throw new Error('offline');
      }
      return new Response(new Uint8Array([4, 3, 2, 1]), { status: 200 });
    });
    vi.stubGlobal('caches', storage);
    vi.stubGlobal('fetch', fetchMock);

    const { loadFontBuffers } = await import('../../../src/engine/assets/loaders');
    await expect(loadFontBuffers()).rejects.toThrow('Failed to fetch asset');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    online = true;
    const buffers = await loadFontBuffers();
    expect(buffers).toHaveLength(3);
    expect(Array.from(buffers[0] ?? [])).toEqual([4, 3, 2, 1]);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('loads frames on demand and retries after a failed fetch', async () => {
    const { storage } = createCacheStorage();
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(new Response(new Uint8Array([9, 8]), { status: 200 }));
    vi.stubGlobal('caches', storage);
    vi.stubGlobal('fetch', fetchMock);

    const { loadFrameBuffer } = await import('../../../src/engine/assets/loaders');
    await expect(loadFrameBuffer('frame-2')).rejects.toThrow('Failed to fetch asset');
    const bytes = await loadFrameBuffer('frame-2');
    expect(Array.from(bytes)).toEqual([9, 8]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns application/wasm Responses for compiler and renderer modules', async () => {
    const { storage } = createCacheStorage();
    const fetchMock = jsonResponseForFetch();
    vi.stubGlobal('caches', storage);
    vi.stubGlobal('fetch', fetchMock);

    const { loadCompilerWasm, loadRendererWasm } =
      await import('../../../src/engine/assets/loaders');
    const compiler = await loadCompilerWasm();
    const renderer = await loadRendererWasm();
    expect(compiler.headers.get('Content-Type')).toBe('application/wasm');
    expect(renderer.headers.get('Content-Type')).toBe('application/wasm');
    expect((await compiler.arrayBuffer()).byteLength).toBe(4);
    expect((await renderer.arrayBuffer()).byteLength).toBe(4);
  });

  it('rejects frame payloads larger than the shared 2 MiB frame limit', async () => {
    const { storage } = createCacheStorage();
    const fetchMock = vi.fn(
      async () =>
        new Response(new Uint8Array([1]), {
          status: 200,
          headers: { 'content-length': String(2 * 1024 * 1024 + 1) },
        }),
    );
    vi.stubGlobal('caches', storage);
    vi.stubGlobal('fetch', fetchMock);
    const { loadFrameBuffer } = await import('../../../src/engine/assets/loaders');
    await expect(loadFrameBuffer('frame-2')).rejects.toThrow('Asset too large');
  });

  it('falls back to network when Cache Storage is unavailable', async () => {
    const fetchMock = jsonResponseForFetch();
    vi.stubGlobal('fetch', fetchMock);
    const { loadFrameBuffer } = await import('../../../src/engine/assets/loaders');
    const bytes = await loadFrameBuffer('frame-3');
    expect(Array.from(bytes)).toEqual([1, 2, 3, 4]);
  });

  it('stores cached responses with content type and marker headers', async () => {
    const { cache, entries, storage } = createCacheStorage();
    const fetchMock = jsonResponseForFetch();
    vi.stubGlobal('caches', storage);
    vi.stubGlobal('fetch', fetchMock);

    const { loadCompilerWasm } = await import('../../../src/engine/assets/loaders');
    const first = await loadCompilerWasm();
    expect(Array.from(new Uint8Array(await first.arrayBuffer()))).toEqual([1, 2, 3, 4]);
    expect(cache.put).toHaveBeenCalledTimes(1);

    const stored = [...entries.values()][0];
    expect(stored?.headers.get('Content-Type')).toBe('application/wasm');
    expect(stored?.headers.get('X-Cover-Maker-Asset')).toBe('1');
    expect(Array.from(new Uint8Array(await stored!.clone().arrayBuffer()))).toEqual([1, 2, 3, 4]);

    const second = await loadCompilerWasm();
    expect(second.headers.get('Content-Type')).toBe('application/wasm');
    expect(Array.from(new Uint8Array(await second.arrayBuffer()))).toEqual([1, 2, 3, 4]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cache.put).toHaveBeenCalledTimes(1);
  });

  it('does not cache failed or oversized asset responses', async () => {
    const { cache, storage } = createCacheStorage();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('nope', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2]), {
          status: 200,
          headers: { 'content-length': String(2 * 1024 * 1024 + 1) },
        }),
      );
    vi.stubGlobal('caches', storage);
    vi.stubGlobal('fetch', fetchMock);

    const { loadFrameBuffer } = await import('../../../src/engine/assets/loaders');
    await expect(loadFrameBuffer('frame-2')).rejects.toThrow('HTTP 503');
    await expect(loadFrameBuffer('frame-2')).rejects.toThrow('Asset too large');
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('prunes stale entries on cache open while retaining current assets and unrelated caches', async () => {
    const { cache, deletedCaches, entries, storage } = createCacheStorage();
    const fetchMock = jsonResponseForFetch();
    vi.stubGlobal('caches', storage);
    vi.stubGlobal('fetch', fetchMock);

    const staleUrl = 'https://app.local/cover-maker/assets/old-font-aaaaaaaa.ttf';
    entries.set(staleUrl, new Response(new Uint8Array([7, 7])));
    const { loadFontBuffers } = await import('../../../src/engine/assets/loaders');
    const buffers = await loadFontBuffers();
    expect(buffers).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(entries.has(staleUrl)).toBe(false);
    expect(cache.delete).toHaveBeenCalledWith(staleUrl);
    expect(entries.size).toBe(3);
    for (const url of entries.keys()) {
      expect(url).not.toBe(staleUrl);
    }
    expect(deletedCaches).toEqual(['cover-maker-typst-v0']);
    expect(storage.delete).not.toHaveBeenCalledWith('unrelated');

    vi.resetModules();
    const reloaded = await import('../../../src/engine/assets/loaders');
    const cached = await reloaded.loadFontBuffers();
    expect(cached).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(entries.size).toBe(3);
  });

  it('tolerates cache.keys failures and missing keys implementations', async () => {
    const failing = createCacheStorage();
    failing.cache.keys.mockRejectedValueOnce(new Error('keys failed'));
    vi.stubGlobal('caches', failing.storage);
    vi.stubGlobal('fetch', jsonResponseForFetch());
    const first = await import('../../../src/engine/assets/loaders');
    await expect(first.loadFontBuffers()).resolves.toHaveLength(3);

    vi.resetModules();
    const missingKeys = createCacheStorage();
    missingKeys.cache.keys = undefined as unknown as ReturnType<typeof vi.fn>;
    vi.stubGlobal('caches', missingKeys.storage);
    vi.stubGlobal('fetch', jsonResponseForFetch());
    const second = await import('../../../src/engine/assets/loaders');
    await expect(second.loadFontBuffers()).resolves.toHaveLength(3);
  });

  it('rejects cross-origin assets before hitting network or cache', async () => {
    vi.stubGlobal('location', { origin: 'https://app.local' });
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { fetchCachedBytes } = await import('../../../src/engine/assets/fetcher');
    const { isSameOrigin } = await import('../../../src/engine/assets/cache');
    expect(isSameOrigin('https://app.local/cover-maker/assets/a.ttf')).toBe(true);
    expect(isSameOrigin('https://evil.example/a.ttf')).toBe(false);
    await expect(fetchCachedBytes('https://evil.example/a.ttf', 1024, 'font/ttf')).rejects.toThrow(
      'Refusing cross-origin asset',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
