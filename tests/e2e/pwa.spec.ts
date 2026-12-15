import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { APP_ORIGIN, APP_PATH, APP_URL, expect, gotoApp, test, trackPage } from './fixtures';

async function waitForServiceWorkerControl(page: Parameters<typeof gotoApp>[0]): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(page.locator('form.input-form')).toBeVisible();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, {
    timeout: 15_000,
  });
}

async function waitForShellCacheEntry(page: Parameters<typeof gotoApp>[0]): Promise<void> {
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const names = await caches.keys();
        for (const name of names.filter((entry) => entry.startsWith('cover-maker-shell-'))) {
          const cache = await caches.open(name);
          const cached = await cache.match(location.pathname);
          if (cached) {
            return true;
          }
        }
        return false;
      }),
    )
    .toBe(true);
}

test.describe('PWA service worker caching', () => {
  test('registers with updateViaCache none, controls the page, and keeps requests same-origin', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const calls = {
        registerOptions: null as null | {
          scriptURL: string;
          scope?: string;
          updateViaCache?: string;
        },
        updates: 0,
      };
      (window as unknown as { __swCalls?: typeof calls }).__swCalls = calls;
      const originalRegister = Object.getOwnPropertyDescriptor(
        ServiceWorkerContainer.prototype,
        'register',
      )?.value as typeof ServiceWorkerContainer.prototype.register;
      ServiceWorkerContainer.prototype.register = function registerPatched(
        this: ServiceWorkerContainer,
        scriptURL,
        options,
      ) {
        calls.registerOptions = {
          scriptURL: String(scriptURL),
          scope: options?.scope,
          updateViaCache: options?.updateViaCache,
        };
        return originalRegister.call(this, scriptURL, options);
      } as typeof ServiceWorkerContainer.prototype.register;
      const originalUpdate = Object.getOwnPropertyDescriptor(
        ServiceWorkerRegistration.prototype,
        'update',
      )?.value as typeof ServiceWorkerRegistration.prototype.update;
      ServiceWorkerRegistration.prototype.update = function updatePatched(
        this: ServiceWorkerRegistration,
      ) {
        calls.updates += 1;
        return originalUpdate.call(this);
      } as typeof ServiceWorkerRegistration.prototype.update;
    });

    const tracker = trackPage(page);
    await gotoApp(page);
    const registrationInfo = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return {
        scope: registration.scope,
        active: registration.active?.scriptURL ?? '',
      };
    });
    expect(registrationInfo.active).toContain(`${APP_PATH}sw.js`);
    expect(registrationInfo.scope).toBe(APP_URL);

    await page.reload();
    await expect(page.locator('form.input-form')).toBeVisible();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await expect
      .poll(async () =>
        page.evaluate(
          () =>
            (window as unknown as { __swCalls?: { registerOptions: unknown } }).__swCalls
              ?.registerOptions ?? null,
        ),
      )
      .not.toBeNull();
    await page.waitForTimeout(150);

    const calls = await page.evaluate(
      () =>
        (
          window as unknown as {
            __swCalls?: {
              registerOptions: { scriptURL: string; scope?: string; updateViaCache?: string };
              updates: number;
            };
          }
        ).__swCalls,
    );
    expect(calls?.registerOptions.updateViaCache).toBe('none');
    expect(calls?.registerOptions.scope).toBe(APP_PATH);
    expect(calls?.registerOptions.scriptURL).toContain(`${APP_PATH}sw.js`);

    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect
      .poll(async () =>
        page.evaluate(
          () => (window as unknown as { __swCalls?: { updates: number } }).__swCalls?.updates ?? 0,
        ),
      )
      .toBe(1);

    const cacheUrls = await page.evaluate(async () => {
      const names = await caches.keys();
      const urls: string[] = [];
      for (const name of names) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          urls.push(request.url);
        }
      }
      return { names, urls };
    });
    expect(cacheUrls.names.some((name) => /^cover-maker-shell-[a-z0-9]+$/.test(name))).toBe(true);
    for (const url of cacheUrls.urls) {
      const parsed = new URL(url);
      expect(parsed.origin).toBe(APP_ORIGIN);
      expect(parsed.pathname.startsWith(APP_PATH)).toBe(true);
    }
    expect(
      cacheUrls.urls.some((url) =>
        /\/assets\/index-[A-Za-z0-9_-]+\.js$/.test(new URL(url).pathname),
      ),
    ).toBe(true);
    expect(
      cacheUrls.urls.some((url) =>
        /\/assets\/index-[A-Za-z0-9_-]+\.css$/.test(new URL(url).pathname),
      ),
    ).toBe(true);
    expect(cacheUrls.urls.some((url) => /\.(?:wasm|ttf)$/i.test(new URL(url).pathname))).toBe(
      false,
    );
    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.failedRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('serves fresh HTML on the next reload after a deploy is written to disk', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await waitForServiceWorkerControl(page);
    await waitForShellCacheEntry(page);

    const indexPath = path.resolve('dist/index.html');
    const originalIndex = await readFile(indexPath, 'utf8');
    const marker = `fresh-deploy-${Date.now()}`;
    try {
      await writeFile(
        indexPath,
        originalIndex.replace('</body>', `<div id="fresh-deploy-marker">${marker}</div></body>`),
        'utf8',
      );
      await page.reload();
      await expect(page.locator('form.input-form')).toBeVisible();
      await expect(page.locator('#fresh-deploy-marker')).toHaveText(marker);

      const cachedShell = await page.evaluate(async () => {
        const names = await caches.keys();
        for (const name of names.filter((entry) => entry.startsWith('cover-maker-shell-'))) {
          const cache = await caches.open(name);
          const cached = await cache.match(location.pathname);
          if (cached) {
            return cached.text();
          }
        }
        return '';
      });
      expect(cachedShell).toContain(marker);
    } finally {
      await writeFile(indexPath, originalIndex, 'utf8');
    }

    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('falls back to the cached shell for offline navigation', async ({ page, context }) => {
    await gotoApp(page);
    await waitForServiceWorkerControl(page);
    await waitForShellCacheEntry(page);

    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.locator('form.input-form')).toBeVisible();
      await expect(page.getByTestId('preview-status')).toHaveText('បំពេញព័ត៌មាន ដើម្បីមើលគម្របជាមុន');
    } finally {
      await context.setOffline(false);
    }
  });

  test('new activation removes old shell caches but preserves typst and unrelated caches', async ({
    page,
  }) => {
    // Load a non-app same-origin resource first so caches can be seeded before the SW registers.
    await page.goto(`${APP_URL}manifest.webmanifest`);
    await page.evaluate(async () => {
      await caches.open('cover-maker-shell-staleold');
      await caches.open('cover-maker-typst-v1');
      await caches.open('unrelated-cache');
    });

    await gotoApp(page);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await expect
      .poll(async () =>
        page.evaluate(async () => (await caches.keys()).includes('cover-maker-shell-staleold')),
      )
      .toBe(false);

    await page.reload();
    await expect(page.locator('form.input-form')).toBeVisible();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await waitForShellCacheEntry(page);

    const names = await page.evaluate(() => caches.keys());
    expect(names).toContain('cover-maker-typst-v1');
    expect(names).toContain('unrelated-cache');
    expect(names).not.toContain('cover-maker-shell-staleold');
    expect(names.filter((name) => name.startsWith('cover-maker-shell-'))).toHaveLength(1);
  });

  test('revalidates un-hashed manifest and icon metadata network-first', async ({ page }) => {
    await gotoApp(page);
    await waitForServiceWorkerControl(page);

    const manifestPath = path.resolve('dist/manifest.webmanifest');
    const iconPath = path.resolve('dist/favicon-32.png');
    const originalManifest = await readFile(manifestPath, 'utf8');
    const originalIcon = await readFile(iconPath);
    try {
      const before = await page.evaluate(async () => {
        const manifest = (await (await fetch('./manifest.webmanifest')).json()) as {
          description: string;
        };
        const icon = await (await fetch('./favicon-32.png')).arrayBuffer();
        return { description: manifest.description, iconBytes: icon.byteLength };
      });

      const marker = `fresh-metadata-${Date.now()}`;
      const manifest = JSON.parse(originalManifest) as { description: string };
      manifest.description = `${manifest.description} ${marker}`;
      await writeFile(manifestPath, JSON.stringify(manifest), 'utf8');
      await writeFile(iconPath, Buffer.concat([originalIcon, Buffer.from([1, 2, 3, 4])]));

      const after = await page.evaluate(async () => {
        const response = await fetch('./manifest.webmanifest');
        const manifestPayload = (await response.json()) as { description: string };
        const icon = await (await fetch('./favicon-32.png')).arrayBuffer();
        return { description: manifestPayload.description, iconBytes: icon.byteLength };
      });
      expect(after.description).toContain(marker);
      expect(after.description).not.toBe(before.description);
      expect(after.iconBytes).toBe(before.iconBytes + 4);
    } finally {
      await writeFile(manifestPath, originalManifest, 'utf8');
      await writeFile(iconPath, originalIcon);
    }
  });
});
