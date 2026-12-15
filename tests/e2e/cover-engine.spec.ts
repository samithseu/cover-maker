import {
  APP_ORIGIN,
  APP_PATH,
  downloadPdf,
  expect,
  fillValidForm,
  gotoApp,
  test,
  trackPage,
  waitForPreview,
  waitForPreviewUpdate,
} from './fixtures';

test.describe('cover engine UI', () => {
  test('lazy-loads WASM only after valid input and renders an isolated blob image', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);

    await expect(page.getByTestId('preview-status')).toHaveText('បំពេញព័ត៌មាន ដើម្បីមើលគម្របជាមុន');
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(false);
    expect(tracker.wasmRequests).toHaveLength(0);

    await page.locator('#school').fill('វិទ្យាល័យ');
    await page.locator('#grade').focus();
    await page.locator('#grade').blur();
    await page.waitForTimeout(500);
    expect(tracker.wasmRequests).toHaveLength(0);
    await expect(page.locator('#grade-error')).toBeVisible();

    await fillValidForm(page);
    const image = await waitForPreview(page);
    expect(await image.getAttribute('src')).toMatch(
      new RegExp(`^blob:${APP_ORIGIN.replaceAll('.', '\\.')}/`),
    );
    expect(
      await image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
    ).toBeGreaterThan(0);

    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.failedRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('enforces required fields before compiling and announces accessible errors', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);

    await page.locator('#grade').focus();
    await page.locator('#grade').blur();
    await expect(page.locator('#grade-error')).toBeVisible();
    await expect(page.locator('#grade')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#grade')).toHaveAttribute('aria-describedby', 'grade-error');

    await page.getByTestId('download-button').click();
    await expect(page.locator('#school-error')).toBeVisible();
    await expect(page.locator('#book-error')).toBeVisible();
    await expect(page.locator('#name-error')).toBeVisible();
    await expect(page.locator('#year-error')).toBeVisible();
    expect(await page.getByTestId('cover-preview').count()).toBe(0);
    await page.waitForTimeout(500);
    expect(tracker.wasmRequests).toHaveLength(0);
  });

  test('clear resets all fields including frame, design controls, and custom frame', async ({
    page,
  }) => {
    await gotoApp(page);
    await fillValidForm(page, {
      frame: 'frame-3',
      paper: 'a4',
      fontSize: 26,
      textGap: 8,
      textColor: '#ff0000',
    });
    const image = await waitForPreview(page);
    const oldSrc = await image.getAttribute('src');
    await page.locator('#custom-frame-file').setInputFiles('img/frame-2.png');
    await expect(page.locator('#border-type')).toHaveValue('custom');
    await waitForPreviewUpdate(page, oldSrc);

    await page.getByTestId('clear-button').click();
    await expect(page.locator('#school')).toHaveValue('');
    await expect(page.locator('#grade')).toHaveValue('');
    await expect(page.locator('#book')).toHaveValue('');
    await expect(page.locator('#name')).toHaveValue('');
    await expect(page.locator('#year')).toHaveValue('');
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await expect(page.locator('#border-type option[value="custom"]')).toHaveCount(0);
    await expect(page.getByTestId('custom-frame-remove')).toHaveCount(0);
    await expect(page.locator('#custom-frame-file')).toHaveValue('');
    await expect(page.locator('#paper-size')).toHaveValue('a5');
    await expect(page.locator('#font-size')).toHaveValue('20');
    await expect(page.locator('#text-gap')).toHaveValue('0');
    await expect(page.locator('#text-color')).toHaveValue('#000000');
    expect(await page.getByTestId('cover-preview').count()).toBe(0);
    await expect(page.getByTestId('preview-status')).toHaveText('បំពេញព័ត៌មាន ដើម្បីមើលគម្របជាមុន');
  });

  test('rapid edits settle on the latest input', async ({ page }) => {
    await gotoApp(page);
    await fillValidForm(page);
    const image = await waitForPreview(page);
    const firstSrc = await image.getAttribute('src');

    await page.locator('#book').fill('A,B,C');
    await page.locator('#book').fill('A,B,C,D');
    await waitForPreviewUpdate(page, firstSrc);

    const bytes = await downloadPdf(page);
    const { PDFDocument } = await import('pdf-lib');
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(2);
  });

  test('reuses Cache Storage assets on reload', async ({ page }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page);
    await waitForPreview(page);

    const compilerRequests = tracker.wasmRequests.filter((url) =>
      url.includes('typst_ts_web_compiler'),
    );
    expect(compilerRequests).toHaveLength(1);

    const cacheState = await page.evaluate(async () => {
      const names = await caches.keys();
      const cache = await caches.open('cover-maker-typst-v1');
      const keys = await cache.keys();
      return { names, urls: keys.map((request) => request.url) };
    });
    expect(cacheState.names).toContain('cover-maker-typst-v1');
    expect(cacheState.urls.some((url) => url.includes('typst_ts_web_compiler'))).toBe(true);
    expect(cacheState.urls.some((url) => url.includes('typst_ts_renderer'))).toBe(true);

    await page.reload();
    await expect(page.locator('form.input-form')).toBeVisible();
    const wasmCountBefore = tracker.wasmRequests.length;
    await fillValidForm(page);
    await waitForPreview(page);
    const wasmAfterReload = tracker.wasmRequests
      .slice(wasmCountBefore)
      .filter((url) => url.includes('typst_ts_web_compiler') || url.includes('typst_ts_renderer'));
    expect(wasmAfterReload).toEqual([]);
    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('mobile viewport remains usable through preview and download', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoApp(page);
    await fillValidForm(page, { frame: 'frame-10' });
    const image = await waitForPreview(page);
    const box = await image.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.width ?? 0).toBeLessThanOrEqual(390);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect.poll(async () => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const stickyPane = await page.locator('.preview-pane').boundingBox();
    expect(Math.abs(stickyPane?.y ?? 99)).toBeLessThan(1.5);
    const stickyImage = await image.boundingBox();
    expect((stickyImage?.y ?? -1) >= -0.5).toBe(true);
    expect((stickyImage?.y ?? 0) + (stickyImage?.height ?? 0)).toBeLessThanOrEqual(844.5);
    await expect(page.getByTestId('download-button')).toBeVisible();
    await expect(page.getByTestId('download-button')).toBeEnabled();
    const bytes = await downloadPdf(page);
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe('%PDF-');
  });

  test('shows layout-neutral idle copy with polite status semantics at desktop and mobile widths', async ({
    page,
  }) => {
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await gotoApp(page);
      const status = page.getByTestId('preview-status');
      await expect(status).toHaveText('បំពេញព័ត៌មាន ដើម្បីមើលគម្របជាមុន');
      await expect(status).toHaveAttribute('role', 'status');
      await expect(status).toHaveAttribute('aria-live', 'polite');
      await expect(status).toHaveAttribute('aria-atomic', 'true');
    }
  });

  test('serves every request from the project subpath', async ({ page }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page);
    await waitForPreview(page);
    await downloadPdf(page);

    const nonBlobRequests = tracker.requestUrls.filter(
      (url) => !url.startsWith('blob:') && !url.startsWith('data:'),
    );
    for (const url of nonBlobRequests) {
      const parsed = new URL(url);
      expect(parsed.origin).toBe(APP_ORIGIN);
      expect(parsed.pathname.startsWith(APP_PATH)).toBe(true);
    }
  });
});
