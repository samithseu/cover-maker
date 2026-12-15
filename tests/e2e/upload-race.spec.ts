import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  expect,
  fillValidForm,
  gotoApp,
  test,
  trackPage,
  waitForPreview,
  waitForPreviewUpdate,
} from './fixtures';

async function delayDecoding(page: Parameters<typeof gotoApp>[0], delayMs = 800): Promise<void> {
  await page.evaluate((ms) => {
    const original = window.createImageBitmap.bind(window);
    window.createImageBitmap = ((...args: Parameters<typeof createImageBitmap>) => {
      return new Promise<ImageBitmap>((resolve, reject) => {
        setTimeout(() => {
          original(...args).then(resolve, reject);
        }, ms);
      });
    }) as typeof createImageBitmap;
  }, delayMs);
}

test.describe('custom frame upload races and recovery', () => {
  test('ignores a late upload result after Clear during upload', async ({ page }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page);
    await waitForPreview(page);
    await delayDecoding(page, 800);

    const frameBytes = await readFile(path.resolve('img/frame-2.png'));
    await page.locator('#custom-frame-file').setInputFiles({
      name: 'clear-race.png',
      mimeType: 'image/png',
      buffer: frameBytes,
    });
    await expect(page.getByText('កំពុងពិនិត្យរូបភាពស៊ុម...')).toBeVisible();
    await expect(page.locator('#custom-frame-file')).toHaveAttribute('aria-busy', 'true');

    await page.getByTestId('clear-button').click();
    await expect(page.locator('#school')).toHaveValue('');
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await expect(page.getByTestId('custom-frame-remove')).toHaveCount(0);
    await expect(page.getByTestId('custom-frame-error')).toHaveCount(0);
    await expect(page.getByText('កំពុងពិនិត្យរូបភាពស៊ុម...')).toHaveCount(0);
    await expect(page.locator('#custom-frame-file')).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('#custom-frame-file')).toHaveValue('');

    await page.waitForTimeout(1000);
    await expect(page.locator('#school')).toHaveValue('');
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await expect(page.locator('#border-type option[value="custom"]')).toHaveCount(0);
    await expect(page.getByTestId('custom-frame-remove')).toHaveCount(0);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('ignores a late upload result after Remove during upload', async ({ page }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page);
    await waitForPreview(page);

    const frame2 = await readFile(path.resolve('img/frame-2.png'));
    await page.locator('#custom-frame-file').setInputFiles({
      name: 'existing.png',
      mimeType: 'image/png',
      buffer: frame2,
    });
    await expect(page.locator('#border-type')).toHaveValue('custom');
    await expect(page.getByTestId('custom-frame-remove')).toBeVisible();
    const initialSrc = await page.getByTestId('cover-preview').getAttribute('src');

    await delayDecoding(page, 800);
    const frame3 = await readFile(path.resolve('img/frame-3.png'));
    await page.locator('#custom-frame-file').setInputFiles({
      name: 'remove-race.png',
      mimeType: 'image/png',
      buffer: frame3,
    });
    await expect(page.getByText('កំពុងពិនិត្យរូបភាពស៊ុម...')).toBeVisible();
    await page.getByTestId('custom-frame-remove').click();
    await expect(page.getByTestId('custom-frame-remove')).toHaveCount(0);
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await expect(page.getByText('កំពុងពិនិត្យរូបភាពស៊ុម...')).toHaveCount(0);

    await page.waitForTimeout(1000);
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await expect(page.locator('#border-type option[value="custom"]')).toHaveCount(0);
    await expect(page.getByTestId('custom-frame-remove')).toHaveCount(0);
    const image = await waitForPreviewUpdate(page, initialSrc);
    expect(await image.getAttribute('src')).toMatch(/^blob:/);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('resets a stale upload error on Clear even when no custom frame is selected', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await page.locator('#custom-frame-file').setInputFiles({
      name: 'bad.svg',
      mimeType: 'image/svg+xml',
      buffer: await readFile(path.resolve('img/frame-1.svg')),
    });
    await expect(page.getByTestId('custom-frame-error')).toBeVisible();
    await expect(page.locator('#custom-frame-file')).toHaveAttribute('aria-invalid', 'true');

    await page.getByTestId('clear-button').click();
    await expect(page.getByTestId('custom-frame-error')).toHaveCount(0);
    await expect(page.locator('#custom-frame-file')).toHaveAttribute('aria-invalid', 'false');
    await expect(page.locator('#custom-frame-file')).toHaveAttribute(
      'aria-describedby',
      'custom-frame-hint',
    );
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('surfaces read failures and recovers through valid and invalid uploads', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page);
    const image = await waitForPreview(page);
    let previousSrc = await image.getAttribute('src');
    const frameBytes = await readFile(path.resolve('img/frame-2.png'));

    await page.evaluate(() => {
      const target = window as unknown as { __restoreArrayBuffer?: () => void };
      const descriptor = Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer');
      if (descriptor) {
        target.__restoreArrayBuffer = () => {
          Object.defineProperty(Blob.prototype, 'arrayBuffer', descriptor);
        };
        Object.defineProperty(Blob.prototype, 'arrayBuffer', {
          configurable: true,
          writable: true,
          value: () => Promise.reject(new Error('simulated arrayBuffer failure')),
        });
      }
    });
    await page.locator('#custom-frame-file').setInputFiles({
      name: 'read-failure.png',
      mimeType: 'image/png',
      buffer: frameBytes,
    });
    await expect(page.getByTestId('custom-frame-error')).toBeVisible();
    expect(await page.getByTestId('custom-frame-error').textContent()).toMatch(/[\u1780-\u17ff]/);
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await page.evaluate(() => {
      (window as unknown as { __restoreArrayBuffer?: () => void }).__restoreArrayBuffer?.();
    });

    await page.locator('#custom-frame-file').setInputFiles({
      name: 'recovered.png',
      mimeType: 'image/png',
      buffer: frameBytes,
    });
    await expect(page.locator('#border-type')).toHaveValue('custom');
    await expect(page.getByTestId('custom-frame-error')).toHaveCount(0);
    await expect(page.getByTestId('custom-frame-remove')).toBeVisible();
    let updated = await waitForPreviewUpdate(page, previousSrc);
    previousSrc = await updated.getAttribute('src');

    await page.locator('#custom-frame-file').setInputFiles({
      name: 'bad-after-valid.svg',
      mimeType: 'image/svg+xml',
      buffer: await readFile(path.resolve('img/frame-1.svg')),
    });
    await expect(page.getByTestId('custom-frame-error')).toBeVisible();
    await expect(page.locator('#border-type')).toHaveValue('custom');
    await expect(page.getByTestId('custom-frame-remove')).toBeVisible();

    await page.locator('#custom-frame-file').setInputFiles({
      name: 'final-valid.png',
      mimeType: 'image/png',
      buffer: await readFile(path.resolve('img/frame-3.png')),
    });
    await expect(page.getByTestId('custom-frame-error')).toHaveCount(0);
    await expect(page.locator('#border-type option[value="custom"]')).toContainText(
      'final-valid.png',
    );
    updated = await waitForPreviewUpdate(page, previousSrc);
    expect(await updated.getAttribute('src')).toMatch(/^blob:/);
    expect(tracker.consoleErrors).toEqual([]);
  });
});
