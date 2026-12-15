import {
  downloadPdf,
  expect,
  fillValidForm,
  gotoApp,
  test,
  trackPage,
  waitForPreview,
} from './fixtures';
import { waitForServiceWorkerControl, waitForShellCacheEntry } from './helpers/cache';

test.describe('offline preview and PDF export', () => {
  test('serves the cached shell, cached preview, and PDF export after online warm-up', async ({
    page,
    context,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await waitForServiceWorkerControl(page);
    await waitForShellCacheEntry(page);

    await fillValidForm(page, {
      school: 'Offline School',
      grade: '12A',
      book: 'Math, Khmer',
      name: 'Offline User',
      year: '2026',
      frame: 'frame-1',
    });
    await waitForPreview(page);

    const typstCacheReady = await page.evaluate(async () => {
      const cache = await caches.open('cover-maker-typst-v1');
      const keys = (await cache.keys()).map((request) => request.url);
      return {
        compiler: keys.some((url) => url.includes('typst_ts_web_compiler_bg')),
        renderer: keys.some((url) => url.includes('typst_ts_renderer_bg')),
        font: keys.some((url) => url.includes('KHMMOOL1')),
        frame: keys.some((url) => url.includes('frame-1')),
      };
    });
    expect(typstCacheReady).toEqual({ compiler: true, renderer: true, font: true, frame: true });
    expect(tracker.consoleErrors).toEqual([]);

    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.locator('form.input-form')).toBeVisible();
      await expect(page.locator('#school')).toHaveValue('Offline School');
      await waitForPreview(page);
      const bytes = await downloadPdf(page);
      expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe('%PDF-');
    } finally {
      await context.setOffline(false);
    }

    expect(tracker.externalRequests).toEqual([]);
    // The hashed header logo is outside the service worker's JS/CSS-only immutable
    // allowlist; offline it may fail with the expected browser disconnect error.
    for (const failed of tracker.failedRequests) {
      expect(failed).toContain('cover-maker-logo-header-');
    }
    expect(
      tracker.consoleErrors.filter(
        (message) => !message.includes('net::ERR_INTERNET_DISCONNECTED'),
      ),
    ).toEqual([]);
  });
});
