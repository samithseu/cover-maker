import { getCurrentAssetUrls } from './urls';

export const ASSET_CACHE_NAME = 'cover-maker-typst-v1';
export const ASSET_CACHE_PREFIX = 'cover-maker-typst-';

function getCacheStorage(): CacheStorage | undefined {
  const maybeCaches = (globalThis as { caches?: CacheStorage }).caches;
  return maybeCaches;
}

export function isSameOrigin(url: string): boolean {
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

export function ensureCache(): Promise<Cache | undefined> {
  cacheReady ??= purgeOldCaches().then(openCache);
  return cacheReady;
}
