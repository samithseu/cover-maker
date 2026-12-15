import AxeBuilder from '@axe-core/playwright';
import { expect, fillValidForm, gotoApp, test, waitForPreview } from './fixtures';

function seriousViolations(results: Awaited<ReturnType<AxeBuilder['analyze']>>) {
  return results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
}

test.describe('accessibility', () => {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`initial, error, and preview states have no serious or critical axe violations (${colorScheme})`, async ({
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
    });
  }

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
});
