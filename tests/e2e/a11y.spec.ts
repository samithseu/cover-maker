import { readFile } from 'node:fs/promises';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { VALID_FORM, expect, fillValidForm, gotoApp, test, waitForPreview } from './fixtures';

function seriousViolations(results: Awaited<ReturnType<AxeBuilder['analyze']>>) {
  return results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
}

test.describe('accessibility', () => {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`initial, error, restored, upload, and preview states have no serious or critical axe violations (${colorScheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await gotoApp(page);
      const initial = await new AxeBuilder({ page }).analyze();
      expect(seriousViolations(initial)).toEqual([]);

      await page.getByTestId('download-button').click();
      await expect(page.locator('#school-error')).toBeVisible();
      const errorState = await new AxeBuilder({ page }).analyze();
      expect(seriousViolations(errorState)).toEqual([]);

      await fillValidForm(page);
      await waitForPreview(page);
      const previewState = await new AxeBuilder({ page }).analyze();
      expect(seriousViolations(previewState)).toEqual([]);

      await page.reload();
      await expect(page.locator('#school')).toHaveValue(VALID_FORM.school);
      await waitForPreview(page);
      const restoredState = await new AxeBuilder({ page }).analyze();
      expect(seriousViolations(restoredState)).toEqual([]);

      await page.evaluate(() => {
        const original = window.createImageBitmap.bind(window);
        window.createImageBitmap = ((...args: Parameters<typeof createImageBitmap>) => {
          return new Promise<ImageBitmap>((resolve, reject) => {
            setTimeout(() => {
              original(...args).then(resolve, reject);
            }, 600);
          });
        }) as typeof createImageBitmap;
      });
      const frameBytes = await readFile(path.resolve('img/frame-2.png'));
      await page.locator('#custom-frame-file').setInputFiles({
        name: 'busy-frame.png',
        mimeType: 'image/png',
        buffer: frameBytes,
      });
      await expect(page.getByText('កំពុងពិនិត្យរូបភាពស៊ុម...')).toBeVisible();
      await expect(page.locator('#custom-frame-file')).toHaveAttribute('aria-busy', 'true');
      const uploadingState = await new AxeBuilder({ page }).analyze();
      expect(seriousViolations(uploadingState)).toEqual([]);
      await expect(page.getByTestId('custom-frame-remove')).toBeVisible({ timeout: 15_000 });

      await page.locator('#custom-frame-file').setInputFiles({
        name: 'bad.svg',
        mimeType: 'image/svg+xml',
        buffer: await readFile(path.resolve('img/frame-1.svg')),
      });
      await expect(page.getByTestId('custom-frame-error')).toBeVisible();
      const uploadErrorState = await new AxeBuilder({ page }).analyze();
      expect(seriousViolations(uploadErrorState)).toEqual([]);
    });

    test(`loading and engine-error states have no serious or critical axe violations (${colorScheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await page.route('**/*.wasm', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        await route.abort();
      });
      await gotoApp(page);
      await fillValidForm(page);
      await expect(page.locator('[data-testid="preview-status"]')).toHaveAttribute(
        'data-status',
        /loading|compiling/,
        { timeout: 10_000 },
      );
      await expect(page.getByTestId('preview-stage')).toHaveAttribute('aria-busy', 'true');
      const loadingState = await new AxeBuilder({ page }).analyze();
      expect(seriousViolations(loadingState)).toEqual([]);

      await expect(page.getByTestId('preview-error')).toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId('preview-error')).toHaveAttribute('role', 'alert');
      await expect(page.getByTestId('preview-error')).toHaveAttribute('aria-atomic', 'true');
      const engineErrorState = await new AxeBuilder({ page }).analyze();
      expect(seriousViolations(engineErrorState)).toEqual([]);
    });
  }

  test('exposes a named form landmark, connected labels, required semantics, and atomic live regions', async ({
    page,
  }) => {
    await gotoApp(page);
    const form = page.locator('form.input-form');
    await expect(form).toHaveAttribute('aria-labelledby', 'app-title');
    await expect(page.locator('#app-title')).toHaveText('កម្មវិធីធ្វើក្របសៀវភៅសរសេរ');
    await expect(form).toHaveAttribute('aria-busy', 'false');

    const controls = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
          'form input, form select, form textarea',
        ),
      ).map((element) => ({
        id: element.id,
        hasLabel: (element.labels?.length ?? 0) > 0,
        required: element.required,
        ariaRequired: element.getAttribute('aria-required'),
      })),
    );
    expect(controls.length).toBeGreaterThan(0);
    for (const control of controls) {
      expect(control.hasLabel, `control #${control.id} should have a connected label`).toBe(true);
    }
    for (const id of ['school', 'grade', 'book', 'name', 'year', 'border-type', 'paper-size']) {
      const control = controls.find((entry) => entry.id === id);
      expect(control?.required).toBe(true);
      expect(control?.ariaRequired).toBe('true');
    }
    for (const id of ['font-size', 'text-gap', 'text-color']) {
      expect(controls.find((entry) => entry.id === id)?.ariaRequired).toBe('true');
    }

    const status = page.getByTestId('preview-status');
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toHaveAttribute('aria-live', 'polite');
    await expect(status).toHaveAttribute('aria-atomic', 'true');
    await expect(page.getByTestId('preview-stage')).toHaveAttribute('aria-busy', 'false');

    await page.getByTestId('download-button').click();
    for (const id of ['school-error', 'grade-error', 'book-error', 'name-error', 'year-error']) {
      await expect(page.locator(`#${id}`)).toHaveAttribute('role', 'alert');
      await expect(page.locator(`#${id}`)).toHaveAttribute('aria-atomic', 'true');
    }
    await expect(page.locator('#school')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#school')).toHaveAttribute('aria-describedby', 'school-error');

    const targetHeights = await page.evaluate(() => {
      const ids = [
        'school',
        'book',
        'border-type',
        'paper-size',
        'font-size',
        'text-gap',
        'text-color',
        'custom-frame-file',
      ];
      return ids.map((id) => ({
        id,
        height: document.getElementById(id)?.getBoundingClientRect().height ?? 0,
      }));
    });
    for (const target of targetHeights) {
      expect(target.height, `#${target.id} target height`).toBeGreaterThanOrEqual(43.5);
    }
    for (const testId of ['clear-button', 'download-button']) {
      const height = await page
        .getByTestId(testId)
        .evaluate((element) => element.getBoundingClientRect().height);
      expect(height, `${testId} target height`).toBeGreaterThanOrEqual(43.5);
    }
  });

  test('moves focus to the first invalid field and to the custom frame input after removal', async ({
    page,
  }) => {
    await gotoApp(page);
    await page.getByTestId('download-button').click();
    await expect(page.locator('#school-error')).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.id ?? '')).toBe('school');

    await page.locator('#school').fill('Focus School');
    await page.getByTestId('download-button').click();
    await expect(page.locator('#grade-error')).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.id ?? '')).toBe('grade');

    await page.locator('#grade').fill('11J');
    await page.getByTestId('download-button').click();
    await expect(page.locator('#book-error')).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.id ?? '')).toBe('book');

    const frameBytes = await readFile(path.resolve('img/frame-2.png'));
    await page.locator('#custom-frame-file').setInputFiles({
      name: 'focus-frame.png',
      mimeType: 'image/png',
      buffer: frameBytes,
    });
    await expect(page.getByTestId('custom-frame-remove')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('custom-frame-remove').click();
    await expect(page.getByTestId('custom-frame-remove')).toHaveCount(0);
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await expect
      .poll(async () => page.evaluate(() => document.activeElement?.id ?? ''))
      .toBe('custom-frame-file');
  });

  test('associates labels, announces status/errors, and supports keyboard operation', async ({
    page,
  }) => {
    await gotoApp(page);
    for (const id of ['school', 'grade', 'book', 'name', 'year', 'border-type']) {
      await expect(page.locator(`label[for="${id}"]`)).toBeVisible();
    }
    const status = page.getByTestId('preview-status');
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toHaveAttribute('aria-live', 'polite');

    await page.locator('#school').fill('Keyboard School');
    await page.locator('#grade').fill('11J');
    await page.locator('#book').fill('Math');
    await page.locator('#name').fill('Sokha');
    await page.locator('#year').fill('2025');
    await page.locator('#border-type').selectOption('frame-1');
    await waitForPreview(page);

    await page.locator('#font-size').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#font-size')).toHaveValue('21');
    await expect(page.locator('#font-size-value')).toHaveText('21pt');
    await page.locator('#text-gap').focus();
    await page.keyboard.press('End');
    await expect(page.locator('#text-gap')).toHaveValue('12');
    await expect(page.locator('#text-gap-value')).toHaveText('12pt');

    await page.getByTestId('clear-button').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#school')).toHaveValue('');
    expect(await page.getByTestId('cover-preview').count()).toBe(0);

    await page.getByTestId('download-button').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#school-error')).toBeVisible();
    await expect(page.locator('#school-error')).toHaveAttribute('role', 'alert');
  });

  test('mobile focus scrolling keeps focused controls clear of the sticky preview', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoApp(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('#custom-frame-file').focus();
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const input = document.querySelector('#custom-frame-file');
          const pane = document.querySelector('.preview-pane');
          if (!(input instanceof HTMLElement) || !(pane instanceof HTMLElement)) {
            return -1000;
          }
          return input.getBoundingClientRect().top - pane.getBoundingClientRect().bottom;
        }),
      )
      .toBeGreaterThanOrEqual(-0.5);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const scrollPadding = await page.evaluate(() =>
      Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
    );
    expect(scrollPadding).toBeGreaterThan(0);
  });
});
