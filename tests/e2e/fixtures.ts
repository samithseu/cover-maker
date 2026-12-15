import { readFile } from 'node:fs/promises';
import { test as base, expect, type Page } from '@playwright/test';

export { expect, base as test };

export const APP_ORIGIN = 'http://127.0.0.1:4173';
const configuredBase = process.env.VITE_BASE_PATH ?? '/cover-maker/';
export const APP_PATH = configuredBase.endsWith('/') ? configuredBase : `${configuredBase}/`;
export const APP_URL = `${APP_ORIGIN}${APP_PATH}`;

export interface FormValues {
  school: string;
  grade: string;
  book: string;
  name: string;
  year: string;
  frame: string;
  paper: string;
  fontSize: number;
  textGap: number;
  textColor: string;
}

export const VALID_FORM: FormValues = {
  school: 'វិទ្យាល័យកំពង់ស្ពឺ',
  grade: '11J',
  book: 'ភាសាខ្មែរ, គណិតវិទ្យា',
  name: 'សុខ សុវណ្ណ',
  year: '២០២៥ - ២០២៦',
  frame: 'frame-1',
  paper: 'a5',
  fontSize: 20,
  textGap: 0,
  textColor: '#000000',
};

export interface PageTracker {
  externalRequests: string[];
  failedRequests: string[];
  wasmRequests: string[];
  requestUrls: string[];
  consoleErrors: string[];
  dialogs: string[];
}

export function trackPage(page: Page): PageTracker {
  const tracker: PageTracker = {
    externalRequests: [],
    failedRequests: [],
    wasmRequests: [],
    requestUrls: [],
    consoleErrors: [],
    dialogs: [],
  };
  page.on('request', (request) => {
    const url = request.url();
    tracker.requestUrls.push(url);
    if (url.startsWith('blob:') || url.startsWith('data:')) {
      return;
    }
    try {
      if (new URL(url).origin !== APP_ORIGIN) {
        tracker.externalRequests.push(url);
      }
    } catch {
      tracker.externalRequests.push(url);
    }
    if (/\.wasm(\?|$)/.test(url)) {
      tracker.wasmRequests.push(url);
    }
  });
  page.on('requestfailed', (request) => {
    tracker.failedRequests.push(`${request.url()} :: ${request.failure()?.errorText ?? 'failed'}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      tracker.consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    tracker.consoleErrors.push(`pageerror: ${error.message}`);
  });
  page.on('dialog', async (dialog) => {
    tracker.dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  return tracker;
}

export async function gotoApp(page: Page): Promise<void> {
  await page.goto(APP_PATH);
  await expect(page.locator('form.input-form')).toBeVisible();
}

export async function fillValidForm(
  page: Page,
  overrides: Partial<FormValues> = {},
): Promise<void> {
  const values: FormValues = { ...VALID_FORM, ...overrides };
  await page.locator('#school').fill(values.school);
  await page.locator('#grade').fill(values.grade);
  await page.locator('#book').fill(values.book);
  await page.locator('#name').fill(values.name);
  await page.locator('#year').fill(values.year);
  await page.locator('#border-type').selectOption(values.frame);
  await page.locator('#paper-size').selectOption(values.paper);
  await setControlValue(page, '#font-size', values.fontSize);
  await setControlValue(page, '#text-gap', values.textGap);
  await setControlValue(page, '#text-color', values.textColor);
}

export async function setControlValue(
  page: Page,
  selector: string,
  value: string | number,
): Promise<void> {
  await page.locator(selector).evaluate((element, nextValue) => {
    const input = element as HTMLInputElement;
    input.value = String(nextValue);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

export async function waitForPreview(page: Page) {
  const image = page.getByTestId('cover-preview');
  await expect(image).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('preview-status')).toHaveText('គម្របរួចរាល់', {
    timeout: 60_000,
  });
  await expect
    .poll(async () => image.evaluate((element) => (element as HTMLImageElement).naturalWidth), {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
  return image;
}

export async function waitForPreviewUpdate(page: Page, previousSrc: string | null) {
  const image = page.getByTestId('cover-preview');
  if (previousSrc !== null) {
    await expect(image).not.toHaveAttribute('src', previousSrc, { timeout: 60_000 });
  } else {
    await expect(image).toBeVisible({ timeout: 60_000 });
  }
  await expect(page.getByTestId('preview-status')).toHaveText('គម្របរួចរាល់', {
    timeout: 60_000,
  });
  return image;
}

export async function downloadPdf(page: Page): Promise<Uint8Array> {
  const downloadPromise = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByTestId('download-button').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('cover-maker.pdf');
  const filePath = await download.path();
  if (!filePath) {
    throw new Error('Download path was unavailable');
  }
  return new Uint8Array(await readFile(filePath));
}

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    disableFontFace: true,
  });
  const document = await loadingTask.promise;
  try {
    let text = '';
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const pdfPage = await document.getPage(pageNumber);
      const content = await pdfPage.getTextContent();
      text += content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
      text += '\n';
    }
    return text;
  } finally {
    await loadingTask.destroy();
  }
}
