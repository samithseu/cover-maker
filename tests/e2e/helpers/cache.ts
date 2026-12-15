import type { Page } from '@playwright/test';
import { expect } from '../fixtures';

export async function waitForServiceWorkerControl(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(page.locator('form.input-form')).toBeVisible();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, {
    timeout: 15_000,
  });
}

export async function waitForShellCacheEntry(page: Page): Promise<void> {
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

export async function cacheContents(page: Page): Promise<{
  urls: string[];
  bodies: number[][];
}> {
  return page.evaluate(async () => {
    const names = await caches.keys();
    const urls: string[] = [];
    const bodies: number[][] = [];
    for (const name of names) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        urls.push(request.url);
        const response = await cache.match(request);
        if (response) {
          const buffer = await response.arrayBuffer();
          bodies.push(Array.from(new Uint8Array(buffer).slice(0, 32)));
        }
      }
    }
    return { urls, bodies };
  });
}
