import compilerWasmUrl from '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm?url';
import rendererWasmUrl from '@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm?url';
import khmerFontUrl from '../../fonts/KHMMOOL1.ttf?url';
import interRegularUrl from '../../fonts/inter-regular.ttf?url';
import interBoldUrl from '../../fonts/inter-bold.ttf?url';
import { FRAME_MANIFEST, FRAME_MAX_BYTES, getFrameAsset } from '../cover/frames';
import type { FrameId } from '../cover/types';

export const ASSET_CACHE_NAME = 'cover-maker-typst-v1';
const ASSET_CACHE_PREFIX = 'cover-maker-typst-';

const ASSET_SIZE_LIMITS = {
  wasm: 40 * 1024 * 1024,
  font: 5 * 1024 * 1024,
  frame: FRAME_MAX_BYTES,
} as const;

export function resolveAssetUrl(url: string): string {
  return new URL(url, import.meta.url).href;
}

export function getCompilerWasmUrl(): string {
  return resolveAssetUrl(compilerWasmUrl);
}

export function getRendererWasmUrl(): string {
  return resolveAssetUrl(rendererWasmUrl);
}

function getCacheStorage(): CacheStorage | undefined {
  const maybeCaches = (globalThis as { caches?: CacheStorage }).caches;
  return maybeCaches;
}

function getCurrentAssetUrls(): Set<string> {
  return new Set([
    resolveAssetUrl(compilerWasmUrl),
    resolveAssetUrl(rendererWasmUrl),
    resolveAssetUrl(khmerFontUrl),
    resolveAssetUrl(interRegularUrl),
    resolveAssetUrl(interBoldUrl),
    ...FRAME_MANIFEST.map((entry) => resolveAssetUrl(entry.url)),
  ]);
}

async function pruneStaleEntries(cache: Cache): Promise<void> {
  if (typeof cache.keys !== 'function') {
    return;
  }
  try {
    const allowlist = getCurrentAssetUrls();
    const requests = await cache.keys();
    await Promise.all(
      requests.map(async (request) => {
        const url = typeof request === 'string' ? request : request.url;
        if (allowlist.has(url) || !isSameOrigin(url)) {
          return;
        }
        try {
          await cache.delete(url);
        } catch {
          // Individual entry deletion failures are non-fatal.
        }
      }),
    );
  } catch {
    // Cache pruning is best-effort and must never block asset loading.
  }
}

async function openCache(): Promise<Cache | undefined> {
  const cacheStorage = getCacheStorage();
  if (!cacheStorage) {
    return undefined;
  }
  try {
    const cache = await cacheStorage.open(ASSET_CACHE_NAME);
    await pruneStaleEntries(cache);
    return cache;
  } catch {
    return undefined;
  }
}

async function purgeOldCaches(): Promise<void> {
  const cacheStorage = getCacheStorage();
  if (!cacheStorage) {
    return;
  }
  try {
    const names = await cacheStorage.keys();
    await Promise.all(
      names
        .filter((name) => name.startsWith(ASSET_CACHE_PREFIX) && name !== ASSET_CACHE_NAME)
        .map((name) => cacheStorage.delete(name)),
    );
  } catch {
    // Cache Storage is a best-effort optimization; failure must not block rendering.
  }
}

let cacheReady: Promise<Cache | undefined> | undefined;

function ensureCache(): Promise<Cache | undefined> {
  cacheReady ??= purgeOldCaches().then(openCache);
  return cacheReady;
}

function isSameOrigin(url: string): boolean {
  const locationLike = (globalThis as { location?: { origin?: string } }).location;
  if (!locationLike?.origin) {
    return true;
  }
  try {
    return new URL(url).origin === locationLike.origin;
  } catch {
    return false;
  }
}

async function fetchCachedBytes(
  rawUrl: string,
  maxBytes: number,
  contentType: string,
): Promise<Uint8Array> {
  const url = resolveAssetUrl(rawUrl);
  if (!isSameOrigin(url)) {
    throw new Error(`Refusing cross-origin asset: ${url}`);
  }
  const cache = await ensureCache();
  if (cache) {
    try {
      const hit = await cache.match(url);
      if (hit) {
        const bytes = new Uint8Array(await hit.arrayBuffer());
        if (bytes.byteLength > 0 && bytes.byteLength <= maxBytes) {
          return bytes;
        }
        await cache.delete(url);
      }
    } catch {
      // Ignore cache read failures and fall back to network.
    }
  }

  let response: Response;
  try {
    response = await fetch(url, { credentials: 'same-origin' });
  } catch (error) {
    throw new Error(`Failed to fetch asset ${url}`, { cause: error });
  }
  if (!response.ok) {
    throw new Error(`Failed to fetch asset ${url}: HTTP ${response.status}`);
  }
  const declaredLength = Number(response.headers.get('content-length') ?? '0');
  if (declaredLength > maxBytes) {
    throw new Error(`Asset too large: ${url}`);
  }
  let cacheResponse: Response | undefined;
  if (cache) {
    try {
      cacheResponse = response.clone();
    } catch {
      cacheResponse = undefined;
    }
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
    throw new Error(`Invalid asset size: ${url}`);
  }

  if (cache && cacheResponse) {
    try {
      await cache.put(
        url,
        new Response(cacheResponse.body, {
          headers: {
            'Content-Type': contentType,
            'X-Cover-Maker-Asset': '1',
          },
        }),
      );
    } catch {
      // Quota or private-mode failures are non-fatal.
    }
  }
  return bytes;
}

let fontBuffersPromise: Promise<Uint8Array[]> | undefined;

export function loadFontBuffers(): Promise<Uint8Array[]> {
  fontBuffersPromise ??= ensureCache().then(() =>
    Promise.all([
      fetchCachedBytes(khmerFontUrl, ASSET_SIZE_LIMITS.font, 'font/ttf'),
      fetchCachedBytes(interRegularUrl, ASSET_SIZE_LIMITS.font, 'font/ttf'),
      fetchCachedBytes(interBoldUrl, ASSET_SIZE_LIMITS.font, 'font/ttf'),
    ]),
  );
  return fontBuffersPromise;
}

const frameBuffers = new Map<FrameId, Promise<Uint8Array>>();

export function loadFrameBuffer(frameId: FrameId): Promise<Uint8Array> {
  const asset = getFrameAsset(frameId);
  let pending = frameBuffers.get(frameId);
  if (!pending) {
    pending = ensureCache().then(() =>
      fetchCachedBytes(asset.url, ASSET_SIZE_LIMITS.frame, asset.mime),
    );
    frameBuffers.set(frameId, pending);
    pending.catch(() => {
      frameBuffers.delete(frameId);
    });
  }
  return pending;
}

function ownedArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function toWasmResponse(bytes: Uint8Array): Response {
  return new Response(ownedArrayBuffer(bytes), {
    headers: { 'Content-Type': 'application/wasm' },
  });
}

export async function loadCompilerWasm(): Promise<Response> {
  const bytes = await fetchCachedBytes(compilerWasmUrl, ASSET_SIZE_LIMITS.wasm, 'application/wasm');
  return toWasmResponse(bytes);
}

export async function loadRendererWasm(): Promise<Response> {
  const bytes = await fetchCachedBytes(rendererWasmUrl, ASSET_SIZE_LIMITS.wasm, 'application/wasm');
  return toWasmResponse(bytes);
}
