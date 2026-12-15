import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  APP_ORIGIN,
  APP_PATH,
  APP_URL,
  downloadPdf,
  expect,
  extractPdfText,
  fillValidForm,
  gotoApp,
  test,
  trackPage,
  waitForPreview,
  waitForPreviewUpdate,
} from './fixtures';

test.describe('security and resilience', () => {
  test('injects strict production CSP without unsafe-eval or unsafe-inline', async ({ page }) => {
    await gotoApp(page);
    const csp = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute('content');
    expect(csp).toBeTruthy();
    const policy = csp ?? '';
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(policy).toContain("style-src 'self'");
    expect(policy).toContain("img-src 'self' blob:");
    expect(policy).toContain("connect-src 'self'");
    expect(policy).toContain("worker-src 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).not.toMatch(/(^|[^a-z-])'unsafe-eval'/);
    expect(policy).not.toContain("'unsafe-inline'");
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute(
      'content',
      'strict-origin-when-cross-origin',
    );
  });

  test('ships only one non-executable JSON-LD data block and no inline styles', async ({
    page,
    request,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    const html = await (await request.get(APP_URL)).text();
    expect(html).not.toMatch(/<style\b/i);
    expect(html).not.toMatch(/\sstyle\s*=/i);

    const inlineScripts = await page.evaluate(() =>
      Array.from(document.querySelectorAll('script:not([src])')).map((script) => ({
        type: script.getAttribute('type')?.toLowerCase() ?? '',
        text: script.textContent ?? '',
      })),
    );
    expect(inlineScripts).toHaveLength(1);
    expect(inlineScripts[0]?.type).toBe('application/ld+json');
    expect(() => JSON.parse(inlineScripts[0]?.text ?? '')).not.toThrow();
    expect(await page.locator('#app script').count()).toBe(0);
    expect(html).not.toMatch(/<a\b[^>]*href="https?:\/\//i);
    await expect(page.locator('a[href*="samith.dev"]')).toHaveCount(0);
    await expect(page.locator('.author-credit')).toHaveCount(0);
    await expect(page.locator('meta[name="author"]')).toHaveAttribute('content', 'Samith Seu');
    await expect(page.locator('link[rel="author"]')).toHaveAttribute('href', 'https://samith.dev/');
    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('makes zero external requests and keeps all cache keys same-origin app assets', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page);
    await waitForPreview(page);
    await downloadPdf(page);

    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.failedRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);

    const cacheUrls = await page.evaluate(async () => {
      const names = await caches.keys();
      const urls: string[] = [];
      for (const name of names) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          urls.push(request.url);
        }
      }
      return urls;
    });
    expect(cacheUrls.length).toBeGreaterThan(0);
    for (const url of cacheUrls) {
      expect(new URL(url).origin).toBe(APP_ORIGIN);
      expect(new URL(url).pathname.startsWith(APP_PATH)).toBe(true);
    }
  });

  test('renders HTML and Typst injection payloads literally with no DOM/script execution', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page, {
      school: '#read("/etc/passwd") *bold* $x$',
      grade: '<script>window.__pwned=1</script>',
      book: 'A<img src=x onerror="window.__pwned=2">, B<svg onload="window.__pwned=3">',
      name: 'Sokha</script>',
      year: '`raw`',
      frame: 'frame-1',
    });
    await waitForPreview(page);

    expect(tracker.dialogs).toEqual([]);
    expect(
      await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned),
    ).toBeUndefined();
    expect(await page.locator('img[src="x"]').count()).toBe(0);
    expect(await page.locator('svg[onload]').count()).toBe(0);
    expect(await page.locator('#app script').count()).toBe(0);
    expect(await page.locator('#app img').count()).toBe(2); // header icon + Typst blob preview
    expect(await page.locator('[data-testid="cover-preview"]').getAttribute('src')).toMatch(
      /^blob:/,
    );

    const bytes = await downloadPdf(page);
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe('%PDF-');
    const text = await extractPdfText(bytes);
    const compactText = text.replace(/\s+/g, '');
    expect(compactText).toContain('#read("/etc/passwd")');
    expect(text).toContain('Sokha');
    expect(compactText).toContain('<script>window.__pwned=1</script>');
    expect(compactText).toContain('A<imgsrc=xonerror="window.__pwned=2">');
    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.failedRequests).toEqual([]);
  });

  test('custom frame upload keeps CSP, DOM, and Cache Storage isolation', async ({ page }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page);
    const image = await waitForPreview(page);
    const initialSrc = await image.getAttribute('src');
    const jpegPath = path.resolve('sample-image.jpg');
    const userBytes = new Uint8Array(await readFile(jpegPath));

    await page.locator('#custom-frame-file').setInputFiles({
      name: '../../<img src=x onerror="window.__pwned=9">.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from(userBytes),
    });
    await expect(page.locator('#border-type')).toHaveValue('custom');
    await waitForPreviewUpdate(page, initialSrc);

    expect(await page.locator('img[src="x"]').count()).toBe(0);
    expect(await page.locator('#app script').count()).toBe(0);
    expect(await page.locator('#app img').count()).toBe(2);
    expect(
      await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned),
    ).toBeUndefined();
    expect(tracker.dialogs).toEqual([]);
    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.failedRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);

    const cacheState = await page.evaluate(async () => {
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
            bodies.push(Array.from(new Uint8Array(buffer).slice(0, 16)));
          }
        }
      }
      return { urls, bodies };
    });
    for (const url of cacheState.urls) {
      expect(new URL(url).origin).toBe(APP_ORIGIN);
      expect(new URL(url).pathname.startsWith(APP_PATH)).toBe(true);
      expect(url).not.toContain('custom-frame');
    }
    const userPrefix = Array.from(userBytes.slice(0, 16));
    for (const body of cacheState.bodies) {
      expect(body).not.toEqual(userPrefix);
    }

    await expect
      .poll(async () => page.evaluate(() => localStorage.getItem('cover-maker:form-draft:v1')))
      .not.toBeNull();
    const storageEntries = await page.evaluate(() => {
      const entries: Array<[string, string]> = [];
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (key) {
          entries.push([key, localStorage.getItem(key) ?? '']);
        }
      }
      return entries;
    });
    for (const [key, value] of storageEntries) {
      expect(key.startsWith('cover-maker:')).toBe(true);
      expect(value).not.toContain('customFrame');
      expect(value).not.toContain('__pwned');
      expect(value).not.toContain('<img src=x');
      expect(value).not.toContain('"frameId":"custom"');
      expect(value).not.toContain('sample-image.jpg');
    }

    const bytes = await downloadPdf(page);
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe('%PDF-');

    await page.locator('#custom-frame-file').setInputFiles({
      name: 'bad.svg',
      mimeType: 'image/svg+xml',
      buffer: await readFile(path.resolve('img/frame-1.svg')),
    });
    await expect(page.getByTestId('custom-frame-error')).toBeVisible();
    await expect(page.locator('#border-type')).toHaveValue('custom');
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('surfaces engine load failure and recovers on retry', async ({ page }) => {
    let aborted = 0;
    await page.route('**/*.wasm', async (route) => {
      aborted += 1;
      await route.abort();
    });
    await gotoApp(page);
    await fillValidForm(page);
    const error = page.getByTestId('preview-error');
    await expect(error).toBeVisible({ timeout: 60_000 });
    await expect(error).toHaveAttribute('data-error-code', 'ENGINE_LOAD_FAILED');
    expect(aborted).toBeGreaterThan(0);
    expect(await page.getByTestId('cover-preview').count()).toBe(0);

    await page.unroute('**/*.wasm');
    await page.locator('#book').fill('Retry Subject');
    await waitForPreview(page);
    expect(await page.locator('[data-testid="cover-preview"]').count()).toBe(1);
  });
});
