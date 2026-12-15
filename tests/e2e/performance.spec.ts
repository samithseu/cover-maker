import type { Page } from '@playwright/test';
import { expect, fillValidForm, gotoApp, test, trackPage, waitForPreview } from './fixtures';

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index] ?? 0;
}

async function measurePreviewEdit(page: Page, value: string): Promise<number> {
  return page.evaluate(async (nextValue: string) => {
    const input = document.querySelector('#name');
    if (!(input instanceof HTMLInputElement)) {
      throw new Error('Missing #name input');
    }
    const previousSrc =
      document.querySelector('[data-testid="cover-preview"]')?.getAttribute('src') ?? '';
    const startedAt = performance.now();
    input.value = nextValue;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        observer.disconnect();
        reject(new Error('Timed out waiting for preview update'));
      }, 10_000);
      const finish = () => {
        const image = document.querySelector('[data-testid="cover-preview"]');
        const status = document.querySelector('[data-testid="preview-status"]');
        const src = image?.getAttribute('src') ?? '';
        if (src && src !== previousSrc && status?.textContent?.trim() === 'គម្របរួចរាល់') {
          window.clearTimeout(timeout);
          observer.disconnect();
          if (image instanceof HTMLImageElement) {
            void image
              .decode()
              .catch(() => undefined)
              .then(() => resolve());
          } else {
            resolve();
          }
        }
      };
      const observer = new MutationObserver(finish);
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['src'],
        characterData: true,
      });
      finish();
    });
    return performance.now() - startedAt;
  }, value);
}

test.describe('performance budgets', () => {
  test('keeps WASM lazy before valid input and avoids heavy initial long tasks', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const record: number[] = [];
      (window as unknown as { __coverMakerLongTasks?: number[] }).__coverMakerLongTasks = record;
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            record.push(entry.duration);
          }
        }).observe({ type: 'longtask', buffered: true });
      } catch {
        // longtask may be unavailable in some engines; no assertion depends on it.
      }
    });
    const tracker = trackPage(page);
    await gotoApp(page);
    await expect(page.getByTestId('preview-status')).toHaveText('បំពេញព័ត៌មានខាងលើ ដើម្បីមើលគម្របជាមុន');

    await page.locator('#school').fill('School');
    await page.locator('#grade').focus();
    await page.locator('#grade').blur();
    await page.waitForTimeout(500);

    expect(tracker.wasmRequests).toHaveLength(0);
    expect(
      tracker.requestUrls.some((url) =>
        /compiler\.worker-|renderer-|typst_ts_(web_compiler|renderer)_bg\.wasm/.test(url),
      ),
    ).toBe(false);
    const longTasks = await page.evaluate(
      () => (window as unknown as { __coverMakerLongTasks?: number[] }).__coverMakerLongTasks ?? [],
    );
    expect(longTasks.filter((duration) => duration > 250)).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('overlaps renderer warmup with compiler loading and reuses cached WASM on reload', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    const started = new Map<string, number>();
    const finished = new Map<string, number>();
    page.on('request', (request) => {
      if (/\.wasm(\?|$)/.test(request.url())) {
        started.set(request.url(), Date.now());
      }
    });
    page.on('requestfinished', (request) => {
      if (/\.wasm(\?|$)/.test(request.url())) {
        finished.set(request.url(), Date.now());
      }
    });

    await gotoApp(page);
    await fillValidForm(page);
    await waitForPreview(page);

    const compilerUrls = [...started.keys()].filter((url) =>
      url.includes('typst_ts_web_compiler_bg'),
    );
    const rendererUrls = [...started.keys()].filter((url) => url.includes('typst_ts_renderer_bg'));
    expect(compilerUrls).toHaveLength(1);
    expect(rendererUrls).toHaveLength(1);
    const compilerUrl = compilerUrls[0]!;
    const rendererUrl = rendererUrls[0]!;
    const compilerEnd = finished.get(compilerUrl);
    const rendererEnd = finished.get(rendererUrl);
    expect(compilerEnd).toBeDefined();
    expect(rendererEnd).toBeDefined();
    // Renderer loading must begin while the large compiler WASM is still downloading.
    expect(started.get(rendererUrl)!).toBeLessThan(compilerEnd!);

    const cacheNames = await page.evaluate(() => caches.keys());
    expect(cacheNames).toContain('cover-maker-typst-v1');
    const wasmCountBeforeReload = tracker.wasmRequests.length;
    await page.reload();
    await expect(page.locator('form.input-form')).toBeVisible();
    await fillValidForm(page);
    await waitForPreview(page);
    const wasmAfterReload = tracker.wasmRequests
      .slice(wasmCountBeforeReload)
      .filter(
        (url) => url.includes('typst_ts_web_compiler_bg') || url.includes('typst_ts_renderer_bg'),
      );
    expect(wasmAfterReload).toEqual([]);
    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('meets warm preview and cache-hit latency budgets', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoApp(page);
    await fillValidForm(page);
    await waitForPreview(page);

    // One uncounted warm-up edit after the initial compile.
    await measurePreviewEdit(page, 'Warmup');
    const warmDurations: number[] = [];
    for (let index = 0; index < 10; index += 1) {
      warmDurations.push(await measurePreviewEdit(page, `Warm ${index}`));
    }
    const warmMedian = percentile(warmDurations, 50);
    const warmP95 = percentile(warmDurations, 95);
    console.log(`warm preview edit ms: median=${warmMedian.toFixed(1)}, p95=${warmP95.toFixed(1)}`);
    expect(warmMedian).toBeLessThanOrEqual(180);
    expect(warmP95).toBeLessThanOrEqual(250);

    // Warm 8 and Warm 9 are still in the bounded cache (last six entries retained).
    const cacheDurations: number[] = [];
    for (let index = 0; index < 6; index += 1) {
      cacheDurations.push(await measurePreviewEdit(page, index % 2 === 0 ? 'Warm 8' : 'Warm 9'));
    }
    const cacheMedian = percentile(cacheDurations, 50);
    const cacheP95 = percentile(cacheDurations, 95);
    console.log(
      `cached preview edit ms: median=${cacheMedian.toFixed(1)}, p95=${cacheP95.toFixed(1)}`,
    );
    expect(cacheMedian).toBeLessThanOrEqual(50);
    expect(cacheP95).toBeLessThanOrEqual(80);
  });
});
