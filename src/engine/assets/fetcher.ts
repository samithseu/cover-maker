import { ensureCache, isSameOrigin } from './cache';
import { resolveAssetUrl } from './urls';

export async function fetchCachedBytes(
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

export function ownedArrayBuffer(bytes: Uint8Array): ArrayBuffer {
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

export function toWasmResponse(bytes: Uint8Array): Response {
  return new Response(ownedArrayBuffer(bytes), {
    headers: { 'Content-Type': 'application/wasm' },
  });
}
