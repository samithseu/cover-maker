import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  collectServiceWorkerAssets,
  renderServiceWorker,
} from '../../../scripts/build/serviceWorker';

const tempDirs: string[] = [];

async function makeDist(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cover-maker-sw-'));
  tempDirs.push(dir);
  for (const [relative, content] of Object.entries(files)) {
    const full = path.join(dir, relative);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content, 'utf8');
  }
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('service worker generation', () => {
  it('renders the fetch policy, cache names, and allowlists with escaped values', () => {
    const buildId = 'abc"123</script>';
    const source = renderServiceWorker({
      buildId,
      basePath: '/cover-maker',
      immutableAssets: [
        '/cover-maker/assets/index-aaaaaaaa.js',
        '/cover-maker/assets/index-bbbbbbbb.css',
      ],
      publicAssets: ['/cover-maker/manifest.webmanifest', '/cover-maker/favicon-32.png'],
    });

    expect(source).toContain(`const BUILD_ID = ${JSON.stringify(buildId)};`);
    expect(source).toContain('const BASE_PATH = "/cover-maker/";');
    expect(source).toContain('cover-maker-shell-');
    expect(source).toContain(JSON.stringify(`cover-maker-shell-${buildId}`));
    expect(source).toContain('self.skipWaiting()');
    expect(source).toContain('self.clients.claim()');
    expect(source).toContain("cache: 'no-store'");
    expect(source).toContain("cache: 'no-cache'");
    expect(source).toContain("request.mode === 'navigate'");
    expect(source).not.toContain('http://');
    expect(source).not.toContain('https://');
    expect(source).not.toMatch(/\bimportScripts\b/);
    expect(source).not.toMatch(/\.wasm\b|\.ttf\b/);
    expect(source).toContain('/cover-maker/assets/index-aaaaaaaa.js');
    expect(source).toContain('/cover-maker/manifest.webmanifest');
  });

  it('normalizes root base paths and deduplicates/sorts allowlists', () => {
    const source = renderServiceWorker({
      buildId: 'root123',
      basePath: '/',
      immutableAssets: ['/assets/b-12345678.js', '/assets/a-12345678.css', '/assets/b-12345678.js'],
      publicAssets: ['/manifest.webmanifest', '/favicon-32.png'],
    });
    expect(source).toContain('const BASE_PATH = "/";');
    expect(source).toContain(
      'const IMMUTABLE_ASSETS = new Set(["/assets/a-12345678.css","/assets/b-12345678.js"]);',
    );
    expect(source).toContain(
      'const PUBLIC_ASSETS = new Set(["/favicon-32.png","/manifest.webmanifest"]);',
    );
  });

  it('collects only hashed JS/CSS as immutable assets and known public metadata', async () => {
    const dist = await makeDist({
      'index.html': '<html><body>first</body></html>',
      'assets/index-aaaaaaaa.js': 'console.log(1);',
      'assets/index-bbbbbbbb.css': 'body {}',
      'assets/renderer-cccccccc.js': 'export const renderer = 1;',
      'assets/typst-aaaaaaaa.wasm': 'wasm',
      'assets/frame-1-aaaaaaaa.png': 'png',
      'assets/logo-aaaaaaaa.svg': '<svg></svg>',
      'assets/font-aaaaaaaa.ttf': 'ttf',
      'manifest.webmanifest': '{}',
      'favicon-32.png': 'png',
      'og-image.png': 'png',
      'icons/icon-192.png': 'png',
      'icons/icon-512.png': 'png',
      'icons/icon-maskable-512.png': 'png',
      'robots.txt': 'robots',
    });

    const collected = await collectServiceWorkerAssets(dist, '/cover-maker/');
    expect(collected.buildId).toMatch(/^[a-f0-9]{12}$/);
    expect(collected.immutableAssets).toEqual([
      '/cover-maker/assets/index-aaaaaaaa.js',
      '/cover-maker/assets/index-bbbbbbbb.css',
      '/cover-maker/assets/renderer-cccccccc.js',
    ]);
    expect(collected.publicAssets).toEqual([
      '/cover-maker/favicon-32.png',
      '/cover-maker/icons/icon-192.png',
      '/cover-maker/icons/icon-512.png',
      '/cover-maker/icons/icon-maskable-512.png',
      '/cover-maker/manifest.webmanifest',
      '/cover-maker/og-image.png',
    ]);
    expect(collected.immutableAssets.join(' ')).not.toMatch(/\.wasm|\.ttf|\.png|\.svg/);

    const second = await collectServiceWorkerAssets(dist, '/cover-maker/');
    expect(second).toEqual(collected);

    await writeFile(path.join(dist, 'index.html'), '<html><body>second</body></html>', 'utf8');
    const deployed = await collectServiceWorkerAssets(dist, '/cover-maker/');
    expect(deployed.buildId).not.toBe(collected.buildId);

    const rootCollected = await collectServiceWorkerAssets(dist, '/');
    expect(rootCollected.immutableAssets[0]).toBe('/assets/index-aaaaaaaa.js');
    expect(rootCollected.publicAssets).toContain('/manifest.webmanifest');
  });

  it('produces the same build id from the same manifest and index content', async () => {
    const dist = await makeDist({
      'index.html': '<html></html>',
      'assets/index-aaaaaaaa.js': 'console.log(1);',
      'manifest.webmanifest': '{}',
    });
    const first = await collectServiceWorkerAssets(dist);
    const second = await collectServiceWorkerAssets(dist);
    expect(first.buildId).toBe(second.buildId);
    const raw = await readFile(path.join(dist, 'index.html'), 'utf8');
    expect(raw).toContain('<html>');
  });
});
