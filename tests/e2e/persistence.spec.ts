import path from 'node:path';
import {
  APP_URL,
  expect,
  fillValidForm,
  gotoApp,
  test,
  trackPage,
  waitForPreview,
} from './fixtures';

const DRAFT_KEY = 'cover-maker:form-draft:v1';

test.describe('local draft persistence', () => {
  test('restores text fields and design controls after an immediate reload and in a new tab', async ({
    page,
    context,
  }) => {
    await gotoApp(page);
    await fillValidForm(page, {
      school: 'DraftSchool',
      grade: '12A',
      book: 'គណិតវិទ្យា, រូបវិទ្យា',
      name: 'Sokha',
      year: '2026',
      frame: 'frame-3',
      paper: 'a4',
      fontSize: 27,
      textGap: 7,
      textColor: '#336699',
    });
    // Reload before the debounced save timer can fire; pagehide must flush synchronously.
    await page.reload();
    await expect(page.locator('form.input-form')).toBeVisible();

    await expect(page.locator('#school')).toHaveValue('DraftSchool');
    await expect(page.locator('#grade')).toHaveValue('12A');
    await expect(page.locator('#book')).toHaveValue('គណិតវិទ្យា, រូបវិទ្យា');
    await expect(page.locator('#name')).toHaveValue('Sokha');
    await expect(page.locator('#year')).toHaveValue('2026');
    await expect(page.locator('#border-type')).toHaveValue('frame-3');
    await expect(page.locator('#paper-size')).toHaveValue('a4');
    await expect(page.locator('#font-size')).toHaveValue('27');
    await expect(page.locator('#font-size-value')).toHaveText('27pt');
    await expect(page.locator('#text-gap')).toHaveValue('7');
    await expect(page.locator('#text-gap-value')).toHaveText('7pt');
    await expect(page.locator('#text-color')).toHaveValue('#336699');
    await waitForPreview(page);

    const secondPage = await context.newPage();
    try {
      await gotoApp(secondPage);
      await expect(secondPage.locator('#school')).toHaveValue('DraftSchool');
      await expect(secondPage.locator('#grade')).toHaveValue('12A');
      await expect(secondPage.locator('#book')).toHaveValue('គណិតវិទ្យា, រូបវិទ្យា');
      await expect(secondPage.locator('#name')).toHaveValue('Sokha');
      await expect(secondPage.locator('#year')).toHaveValue('2026');
      await expect(secondPage.locator('#border-type')).toHaveValue('frame-3');
      await expect(secondPage.locator('#paper-size')).toHaveValue('a4');
      await expect(secondPage.locator('#font-size')).toHaveValue('27');
      await expect(secondPage.locator('#text-gap')).toHaveValue('7');
      await expect(secondPage.locator('#text-color')).toHaveValue('#336699');
    } finally {
      await secondPage.close();
    }
  });

  test('Clear clears fields and removes the stored draft so reload stays empty/default', async ({
    page,
  }) => {
    await gotoApp(page);
    await fillValidForm(page, {
      frame: 'frame-4',
      paper: 'b5',
      fontSize: 24,
      textGap: 5,
      textColor: '#112233',
    });
    await expect
      .poll(async () => page.evaluate((key) => localStorage.getItem(key) !== null, DRAFT_KEY))
      .toBe(true);

    await page.getByTestId('clear-button').click();
    await expect(page.locator('#school')).toHaveValue('');
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await expect(page.locator('#paper-size')).toHaveValue('a5');
    await expect(page.locator('#font-size')).toHaveValue('20');
    await expect(page.locator('#text-gap')).toHaveValue('0');
    await expect(page.locator('#text-color')).toHaveValue('#000000');
    expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toBeNull();

    await page.reload();
    await expect(page.locator('form.input-form')).toBeVisible();
    await expect(page.locator('#school')).toHaveValue('');
    await expect(page.locator('#grade')).toHaveValue('');
    await expect(page.locator('#book')).toHaveValue('');
    await expect(page.locator('#name')).toHaveValue('');
    await expect(page.locator('#year')).toHaveValue('');
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await expect(page.locator('#paper-size')).toHaveValue('a5');
    await expect(page.locator('#font-size')).toHaveValue('20');
    await expect(page.locator('#text-gap')).toHaveValue('0');
    await expect(page.locator('#text-color')).toHaveValue('#000000');
    await expect(page.getByTestId('preview-status')).toHaveText('បំពេញព័ត៌មាន ដើម្បីមើលគម្របជាមុន');
    expect(await page.getByTestId('cover-preview').count()).toBe(0);
    expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toBeNull();
  });

  test('custom frames are never persisted and a saved custom frame choice downgrades to a built-in frame', async ({
    page,
    context,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page, {
      school: 'CustomDraftSchool',
      grade: '11J',
      book: 'Math',
      name: 'Sokha',
      year: '2025',
    });
    await page.locator('#custom-frame-file').setInputFiles(path.resolve('sample-image.jpg'));
    await expect(page.locator('#border-type')).toHaveValue('custom');
    await expect(page.locator('#border-type option[value="custom"]')).toContainText(
      'sample-image.jpg',
    );
    await waitForPreview(page);

    await expect
      .poll(async () => page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY))
      .not.toBeNull();
    const stored = await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY);
    expect(stored).not.toContain('sample-image.jpg');
    expect(stored).not.toContain('customFrame');
    expect(stored).not.toContain('"custom"');
    const parsedStored = JSON.parse(stored ?? '{}') as Record<string, unknown>;
    expect(parsedStored.frameId).toBe('frame-1');
    expect(parsedStored).not.toHaveProperty('customFrame');

    await page.reload();
    await expect(page.locator('#school')).toHaveValue('CustomDraftSchool');
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await expect(page.locator('#border-type option[value="custom"]')).toHaveCount(0);
    await expect(page.getByTestId('custom-frame-remove')).toHaveCount(0);
    await expect(page.locator('#custom-frame-file')).toHaveValue('');

    // A manually edited payload with frameId "custom" must downgrade on restore.
    await page.evaluate(
      ({ key, payload }) => {
        localStorage.setItem(key, JSON.stringify(payload));
      },
      {
        key: DRAFT_KEY,
        payload: {
          version: 1,
          school: 'DowngradedSchool',
          grade: '11J',
          subjectsText: 'Math',
          name: 'Sokha',
          year: '2025',
          frameId: 'custom',
          customFrame: { name: 'leak.png', bytes: [1, 2, 3] },
          paperSize: 'a5',
          fontSizePt: 20,
          textGapPt: 0,
          textColor: '#000000',
        },
      },
    );
    const restoredPage = await context.newPage();
    try {
      await gotoApp(restoredPage);
      await expect(restoredPage.locator('#school')).toHaveValue('DowngradedSchool');
      await expect(restoredPage.locator('#border-type')).toHaveValue('frame-1');
      await expect(restoredPage.locator('#border-type option[value="custom"]')).toHaveCount(0);
      await expect(restoredPage.getByTestId('custom-frame-remove')).toHaveCount(0);
      await waitForPreview(restoredPage);
    } finally {
      await restoredPage.close();
    }

    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.failedRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('corrupt, wrong-version, and out-of-range payloads never throw or produce invalid state', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);

    const cases = [
      '{not valid json',
      'null',
      '[]',
      JSON.stringify({ version: 2, school: 'WrongVersion' }),
      JSON.stringify({
        version: 1,
        school: 123,
        grade: 'G'.repeat(101),
        subjectsText: 'S'.repeat(2001),
        name: true,
        year: null,
        frameId: 'custom',
        paperSize: 'bogus',
        fontSizePt: 99,
        textGapPt: -4,
        textColor: 'red',
      }),
    ];

    for (const raw of cases) {
      await page.evaluate(
        ({ key, value }) => {
          localStorage.setItem(key, value);
        },
        { key: DRAFT_KEY, value: raw },
      );
      await page.reload();
      await expect(page.locator('form.input-form')).toBeVisible();
      await expect(page.locator('#school')).toHaveValue('');
      await expect(page.locator('#grade')).toHaveValue('');
      await expect(page.locator('#book')).toHaveValue('');
      await expect(page.locator('#name')).toHaveValue('');
      await expect(page.locator('#year')).toHaveValue('');
      await expect(page.locator('#border-type')).toHaveValue('frame-1');
      await expect(page.locator('#paper-size')).toHaveValue('a5');
      await expect(page.locator('#font-size')).toHaveValue('20');
      await expect(page.locator('#text-gap')).toHaveValue('0');
      await expect(page.locator('#text-color')).toHaveValue('#000000');
      await expect(page.getByTestId('preview-status')).toHaveText('បំពេញព័ត៌មាន ដើម្បីមើលគម្របជាមុន');
    }

    expect(tracker.consoleErrors).toEqual([]);
    expect(tracker.externalRequests).toEqual([]);
  });

  test('storage quota and unavailable security failures are silent while editing still works', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page, {
      school: 'QuotaSchool',
      grade: '11J',
      book: 'Math',
      name: 'Sokha',
      year: '2025',
      frame: 'frame-2',
    });
    await waitForPreview(page);
    await expect
      .poll(async () => page.evaluate((key) => localStorage.getItem(key) !== null, DRAFT_KEY))
      .toBe(true);

    await page.addInitScript(() => {
      Storage.prototype.setItem = function setItem() {
        throw new DOMException('quota', 'QuotaExceededError');
      };
      Storage.prototype.removeItem = function removeItem() {
        throw new DOMException('blocked', 'SecurityError');
      };
    });
    await page.reload();
    await expect(page.locator('#school')).toHaveValue('QuotaSchool');
    await expect(page.locator('#border-type')).toHaveValue('frame-2');

    await page.locator('#school').fill('QuotaSchoolEdited');
    await page.waitForTimeout(300);
    await page.getByTestId('clear-button').click();
    await expect(page.locator('#school')).toHaveValue('');
    expect(tracker.consoleErrors).toEqual([]);
    expect(tracker.externalRequests).toEqual([]);
  });

  test('unavailable storage reads and writes do not break startup, preview, or console', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const fail = () => {
        throw new DOMException('blocked', 'SecurityError');
      };
      Storage.prototype.getItem = fail;
      Storage.prototype.setItem = fail;
      Storage.prototype.removeItem = fail;
    });
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page);
    await waitForPreview(page);
    await page.reload();
    await expect(page.locator('form.input-form')).toBeVisible();
    await expect(page.locator('#school')).toHaveValue('');
    await expect(page.locator('#border-type')).toHaveValue('frame-1');

    expect(tracker.consoleErrors).toEqual([]);
    expect(tracker.externalRequests).toEqual([]);
  });

  test('restored draft is announced once via a polite visually hidden live region without stealing focus', async ({
    page,
  }) => {
    await gotoApp(page);
    await fillValidForm(page);
    await page.reload();
    await expect(page.locator('#school')).toHaveValue('វិទ្យាល័យកំពង់ស្ពឺ');

    const status = page.getByTestId('draft-restore-status');
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toHaveAttribute('aria-live', 'polite');
    await expect(status).toHaveAttribute('aria-atomic', 'true');
    await expect(status).toHaveClass(/\bsr-only\b/);
    await expect(status).not.toHaveText('');
    expect((await status.textContent())?.trim()).toBe('បានស្ដារសេចក្តីព្រាងដែលបានរក្សាទុក');
    expect(await page.getByTestId('draft-restore-status').count()).toBe(1);
    expect(await page.evaluate(() => document.activeElement?.id ?? '')).toBe('');
    expect(await status.evaluate((element) => getComputedStyle(element).display !== 'none')).toBe(
      true,
    );
    expect(await page.evaluate(() => new URL(location.href).href)).toBe(APP_URL);
  });
});
