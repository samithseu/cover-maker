import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';

export interface ServiceWorkerBuildOptions {
  buildId: string;
  basePath: string;
  immutableAssets: readonly string[];
  publicAssets: readonly string[];
}

export interface CollectedServiceWorkerAssets {
  buildId: string;
  immutableAssets: string[];
  publicAssets: string[];
}

const SHELL_CACHE_PREFIX = 'cover-maker-shell-';
const HASHED_ASSET_PATTERN = /^assets\/.+-[A-Za-z0-9_-]{6,}\.(?:js|css)$/;
const PUBLIC_ASSET_FILES = [
  'apple-touch-icon.png',
  'favicon-32.png',
  'icons/icon-192.png',
  'icons/icon-256.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'manifest.webmanifest',
  'og-image.png',
] as const;

function normalizeBasePath(basePath: string): string {
  const trimmed = basePath.trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

async function listFiles(dir: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(path.join(dir, prefix), { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await listFiles(dir, relative)));
    } else {
      files.push(relative);
    }
  }
  return files;
}

export async function collectServiceWorkerAssets(
  distDir: string,
  basePath = '/cover-maker/',
): Promise<CollectedServiceWorkerAssets> {
  const base = normalizeBasePath(basePath);
  const files = (await listFiles(distDir)).sort();
  let indexHtml = '';
  try {
    indexHtml = await readFile(path.join(distDir, 'index.html'), 'utf8');
  } catch {
    indexHtml = '';
  }

  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file);
    hash.update('\0');
  }
  hash.update(indexHtml);
  const buildId = hash.digest('hex').slice(0, 12);

  const immutableAssets = files
    .filter((file) => HASHED_ASSET_PATTERN.test(file))
    .map((file) => `${base}${file}`)
    .sort();
  const publicFiles = new Set<string>(PUBLIC_ASSET_FILES);
  const publicAssets = files
    .filter((file) => publicFiles.has(file))
    .map((file) => `${base}${file}`)
    .sort();

  return { buildId, immutableAssets, publicAssets };
}

export function renderServiceWorker(options: ServiceWorkerBuildOptions): string {
  const basePath = normalizeBasePath(options.basePath);
  const shellCache = `${SHELL_CACHE_PREFIX}${options.buildId}`;
  const immutableAssets = [...new Set(options.immutableAssets)].sort();
  const publicAssets = [...new Set(options.publicAssets)].sort();

  return `'use strict';

const BUILD_ID = ${JSON.stringify(options.buildId)};
const BASE_PATH = ${JSON.stringify(basePath)};
const SHELL_CACHE_PREFIX = ${JSON.stringify(SHELL_CACHE_PREFIX)};
const SHELL_CACHE = ${JSON.stringify(shellCache)};
const IMMUTABLE_ASSETS = new Set(${JSON.stringify(immutableAssets)});
const PUBLIC_ASSETS = new Set(${JSON.stringify(publicAssets)});

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const names = await caches.keys();
      const stale = names.filter(
        (name) => name.startsWith(SHELL_CACHE_PREFIX) && name !== SHELL_CACHE,
      );
      await Promise.all(stale.map((name) => caches.delete(name)));
    } catch {
      // Shell cache cleanup is best-effort.
    }
    try {
      await self.clients.claim();
    } catch {
      // Claiming clients is best-effort.
    }
  })());
});

async function handleNavigation(request) {
  let response;
  try {
    response = await fetch(request, { cache: 'no-store', credentials: 'same-origin' });
  } catch {
    try {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(BASE_PATH);
      if (cached) {
        return cached;
      }
    } catch {
      // Fall through to the offline response.
    }
    return new Response('Offline', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  if (response && response.status === 200) {
    try {
      const cache = await caches.open(SHELL_CACHE);
      await cache.put(BASE_PATH, response.clone());
    } catch {
      // Cache writes are best-effort and never block the network response.
    }
  }
  return response;
}

async function handleImmutable(request) {
  try {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(request);
    if (cached) {
      return cached;
    }
  } catch {
    // Ignore cache read failures and fall back to the network.
  }
  const response = await fetch(request, { credentials: 'same-origin' });
  if (response && response.ok) {
    try {
      const cache = await caches.open(SHELL_CACHE);
      await cache.put(request, response.clone());
    } catch {
      // Cache writes are best-effort.
    }
  }
  return response;
}

async function handlePublic(request) {
  try {
    const response = await fetch(request, { cache: 'no-cache', credentials: 'same-origin' });
    if (response && response.ok) {
      try {
        const cache = await caches.open(SHELL_CACHE);
        await cache.put(request, response.clone());
      } catch {
        // Cache writes are best-effort.
      }
    }
    return response;
  } catch {
    try {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(request);
      if (cached) {
        return cached;
      }
    } catch {
      // Fall through to the offline response.
    }
    return new Response('Offline', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') {
    return;
  }
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) {
    return;
  }
  if (!url.pathname.startsWith(BASE_PATH)) {
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }
  if (IMMUTABLE_ASSETS.has(url.pathname)) {
    event.respondWith(handleImmutable(request));
    return;
  }
  if (PUBLIC_ASSETS.has(url.pathname)) {
    event.respondWith(handlePublic(request));
  }
});
`;
}

export function serviceWorkerPlugin(): Plugin {
  let outDir = path.resolve('dist');
  let base = '/';

  return {
    name: 'cover-maker-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      base = config.base || '/';
    },
    async closeBundle() {
      const source = await renderServiceWorkerFromDist(outDir, base);
      await writeFile(path.join(outDir, 'sw.js'), source, 'utf8');
    },
  };
}

async function renderServiceWorkerFromDist(distDir: string, base: string): Promise<string> {
  const basePath = normalizeBasePath(base);
  const assets = await collectServiceWorkerAssets(distDir, basePath);
  return renderServiceWorker({
    buildId: assets.buildId,
    basePath,
    immutableAssets: assets.immutableAssets,
    publicAssets: assets.publicAssets,
  });
}
