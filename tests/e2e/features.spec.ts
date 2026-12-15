import { readFile } from 'node:fs/promises';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { PDFDocument } from 'pdf-lib';
import {
  downloadPdf,
  expect,
  extractPdfText,
  fillValidForm,
  gotoApp,
  setControlValue,
  test,
  trackPage,
  waitForPreview,
  waitForPreviewUpdate,
} from './fixtures';

const MM_TO_PT = 72 / 25.4;

function seriousViolations(results: Awaited<ReturnType<AxeBuilder['analyze']>>) {
  return results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
}

async function pdfPageSize(bytes: Uint8Array): Promise<{
  pageCount: number;
  pages: Array<{ width: number; height: number }>;
}> {
  const pdf = await PDFDocument.load(bytes);
  return {
    pageCount: pdf.getPageCount(),
    pages: pdf.getPages().map((page) => page.getSize()),
  };
}

interface PdfTextItem {
  str: string;
  transform: number[];
  height: number;
}

async function pdfTextItems(bytes: Uint8Array, pageNumber = 1): Promise<PdfTextItem[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    disableFontFace: true,
  });
  const document = await loadingTask.promise;
  try {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    return content.items.flatMap((item) =>
      'str' in item
        ? [{ str: item.str, transform: Array.from(item.transform), height: item.height }]
        : [],
    );
  } finally {
    await loadingTask.destroy();
  }
}

async function pdfHasClipOperator(bytes: Uint8Array, pageNumber = 1): Promise<boolean> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    disableFontFace: true,
  });
  const document = await loadingTask.promise;
  try {
    const page = await document.getPage(pageNumber);
    const operators = await page.getOperatorList();
    const { OPS } = pdfjs;
    return operators.fnArray.some((fn) => fn === OPS.clip || fn === OPS.eoClip);
  } finally {
    await loadingTask.destroy();
  }
}

async function rightHalfIsBlank(page: Parameters<typeof trackPage>[0]): Promise<boolean> {
  const screenshot = await page.getByTestId('cover-preview').screenshot();
  const base64 = screenshot.toString('base64');
  return page.evaluate(async (encoded) => {
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) {
        return false;
      }
      context.drawImage(image, 0, 0);
      const startX = Math.floor(canvas.width / 2) + 8;
      const pixels = context.getImageData(startX, 0, canvas.width - startX, canvas.height).data;
      for (let index = 0; index < pixels.length; index += 4) {
        const red = pixels[index] ?? 0;
        const green = pixels[index + 1] ?? 0;
        const blue = pixels[index + 2] ?? 0;
        if (red < 180 && green < 180 && blue < 180) {
          return false;
        }
      }
      return true;
    } finally {
      URL.revokeObjectURL(url);
    }
  }, base64);
}

async function pdfHasImageXObject(bytes: Uint8Array, pageNumber = 1): Promise<boolean> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    disableFontFace: true,
  });
  const document = await loadingTask.promise;
  try {
    const page = await document.getPage(pageNumber);
    const operators = await page.getOperatorList();
    const { OPS } = pdfjs;
    return operators.fnArray.some(
      (fn) => fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject,
    );
  } finally {
    await loadingTask.destroy();
  }
}

async function pdfHasFillColor(
  bytes: Uint8Array,
  expected: [number, number, number],
  pageNumber = 1,
): Promise<boolean> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    disableFontFace: true,
  });
  const document = await loadingTask.promise;
  try {
    const page = await document.getPage(pageNumber);
    const operators = await page.getOperatorList();
    const { OPS } = pdfjs;
    return operators.fnArray.some((fn, index) => {
      if (fn !== OPS.setFillRGBColor) {
        return false;
      }
      const args = operators.argsArray[index];
      if (!Array.isArray(args) || args.length < 1) {
        return false;
      }
      const first = args[0];
      if (typeof first === 'string' && /^#[0-9a-f]{6}$/i.test(first)) {
        const rgb = [
          Number.parseInt(first.slice(1, 3), 16),
          Number.parseInt(first.slice(3, 5), 16),
          Number.parseInt(first.slice(5, 7), 16),
        ];
        return expected.every((channel, channelIndex) => rgb[channelIndex] === channel);
      }
      if (args.length < 3) {
        return false;
      }
      const raw = args.slice(0, 3).map((value) => Number(value));
      const normalized = raw.some((value) => value > 1) ? raw.map((value) => value / 255) : raw;
      return expected.every((channel, channelIndex) => {
        const target = channel / 255;
        return Math.abs((normalized[channelIndex] ?? 0) - target) < 0.02;
      });
    });
  } finally {
    await loadingTask.destroy();
  }
}

async function cacheContents(page: Parameters<typeof trackPage>[0]): Promise<{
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

test.describe('cover personalization controls', () => {
  test('font size slider updates output, live preview, PDF text size, and keyboard operation', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await expect(page.locator('#font-size')).toHaveValue('20');
    await expect(page.locator('#font-size-value')).toHaveText('20pt');

    await fillValidForm(page, {
      school: 'SizeSchool',
      grade: '11J',
      book: 'Math',
      name: 'Sokha',
      year: '2025',
    });
    let image = await waitForPreview(page);
    const src20 = await image.getAttribute('src');
    const pdf20 = await downloadPdf(page);
    const items20 = await pdfTextItems(pdf20);
    const school20 = items20.find((item) => item.str.includes('SizeSchool'));
    expect(school20).toBeDefined();

    await setControlValue(page, '#font-size', 28);
    await expect(page.locator('#font-size-value')).toHaveText('28pt');
    image = await waitForPreviewUpdate(page, src20);
    const src28 = await image.getAttribute('src');
    expect(src28).not.toBe(src20);

    const pdf28 = await downloadPdf(page);
    expect(Buffer.compare(Buffer.from(pdf28), Buffer.from(pdf20))).not.toBe(0);
    const text = await extractPdfText(pdf28);
    for (const expected of ['SizeSchool', '11J', 'Math', 'Sokha', '2025']) {
      expect(text).toContain(expected);
    }
    const items28 = await pdfTextItems(pdf28);
    const school28 = items28.find((item) => item.str.includes('SizeSchool'));
    expect(school28).toBeDefined();
    expect(school28?.height ?? 0).toBeGreaterThan((school20?.height ?? 0) * 1.25);

    // Keyboard operation on the range control.
    await page.locator('#font-size').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#font-size')).toHaveValue('29');
    await expect(page.locator('#font-size-value')).toHaveText('29pt');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#font-size-value')).toHaveText('28pt');

    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.failedRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('text gap slider updates spacing, PDF output, and extreme values stay clipped in panel', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await expect(page.locator('#text-gap')).toHaveValue('0');
    await expect(page.locator('#text-gap-value')).toHaveText('0pt');

    await fillValidForm(page, {
      school: 'GapSchool',
      grade: '11J',
      book: 'Math',
      name: 'Sokha',
      year: '2025',
    });
    let image = await waitForPreview(page);
    const baseSrc = await image.getAttribute('src');
    const basePdf = await downloadPdf(page);
    const baseItems = await pdfTextItems(basePdf);
    const baseSchool = baseItems.find((item) => item.str.includes('GapSchool'));
    const baseYear = baseItems.find((item) => item.str.includes('2025'));
    expect(baseSchool).toBeDefined();
    expect(baseYear).toBeDefined();
    const baseDistance = Math.abs((baseSchool?.transform[5] ?? 0) - (baseYear?.transform[5] ?? 0));

    await setControlValue(page, '#text-gap', 10);
    await expect(page.locator('#text-gap-value')).toHaveText('10pt');
    image = await waitForPreviewUpdate(page, baseSrc);
    expect(await image.getAttribute('src')).not.toBe(baseSrc);

    const gapPdf = await downloadPdf(page);
    expect(Buffer.compare(Buffer.from(gapPdf), Buffer.from(basePdf))).not.toBe(0);
    const gapItems = await pdfTextItems(gapPdf);
    const gapSchool = gapItems.find((item) => item.str.includes('GapSchool'));
    const gapYear = gapItems.find((item) => item.str.includes('2025'));
    const gapDistance = Math.abs((gapSchool?.transform[5] ?? 0) - (gapYear?.transform[5] ?? 0));
    expect(gapDistance).toBeGreaterThan(baseDistance + 20);

    await page.locator('#text-gap').focus();
    await page.keyboard.press('End');
    await expect(page.locator('#text-gap')).toHaveValue('12');
    await expect(page.locator('#text-gap-value')).toHaveText('12pt');
    await page.keyboard.press('Home');
    await expect(page.locator('#text-gap')).toHaveValue('0');
    await expect(page.locator('#text-gap-value')).toHaveText('0pt');

    // Extreme size + gap with maximum-length content must remain inside the A5 panel.
    const beforeExtremeSrc = await page.getByTestId('cover-preview').getAttribute('src');
    const longSchool = 'W'.repeat(100);
    const longSubject = 'W'.repeat(80);
    await page.locator('#school').fill(longSchool);
    await page.locator('#book').fill(longSubject);
    await setControlValue(page, '#font-size', 32);
    await setControlValue(page, '#text-gap', 12);
    await expect(page.locator('#font-size-value')).toHaveText('32pt');
    await expect(page.locator('#text-gap-value')).toHaveText('12pt');
    const extremeImage = await waitForPreviewUpdate(page, beforeExtremeSrc);
    expect(await extremeImage.getAttribute('src')).toMatch(/^blob:/);
    // With a single subject the right-hand panel is blank; clipped overflow from
    // the left panel must not paint into it.
    expect(await rightHalfIsBlank(page)).toBe(true);
    const extremePdf = await downloadPdf(page);
    const extremeInfo = await pdfPageSize(extremePdf);
    expect(extremeInfo.pageCount).toBe(1);
    expect(extremeInfo.pages[0]?.width).toBeCloseTo(297 * MM_TO_PT, 1);
    expect(extremeInfo.pages[0]?.height).toBeCloseTo(210 * MM_TO_PT, 1);
    expect(await pdfHasClipOperator(extremePdf)).toBe(true);
    const extremeText = (await extractPdfText(extremePdf)).replace(/\s+/g, '');
    expect(extremeText).toContain('11J');
    expect(extremeText).toContain('Sokha');
    expect(extremeText).toContain('W');

    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('text color accepts canonical hex, applies in preview/PDF, and logs zero CSP errors', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await expect(page.locator('#text-color')).toHaveValue('#000000');
    await expect(page.getByTestId('text-color-value')).toHaveText('#000000');

    await fillValidForm(page, {
      school: 'ColorSchool',
      grade: '11J',
      book: 'Math',
      name: 'Sokha',
      year: '2025',
    });
    let image = await waitForPreview(page);
    const baseSrc = await image.getAttribute('src');
    const basePdf = await downloadPdf(page);

    await setControlValue(page, '#text-color', '#ff0000');
    await expect(page.getByTestId('text-color-value')).toHaveText('#ff0000');
    image = await waitForPreviewUpdate(page, baseSrc);
    expect(await image.getAttribute('src')).not.toBe(baseSrc);

    const redPdf = await downloadPdf(page);
    expect(Buffer.compare(Buffer.from(redPdf), Buffer.from(basePdf))).not.toBe(0);
    expect(await pdfHasFillColor(redPdf, [255, 0, 0])).toBe(true);
    expect(await pdfHasFillColor(basePdf, [255, 0, 0])).toBe(false);
    expect(await extractPdfText(redPdf)).toContain('ColorSchool');

    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.failedRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('paper size matrix produces exact PDF dimensions, page counts, and text', async ({
    page,
  }) => {
    const cases = [
      { id: 'a5', widthMm: 297, heightMm: 210 },
      { id: 'a4', widthMm: 420, heightMm: 297 },
      { id: 'b5', widthMm: 352, heightMm: 250 },
      { id: 'letter', widthMm: 431.8, heightMm: 279.4 },
    ] as const;

    await gotoApp(page);
    await expect(page.locator('#paper-size')).toHaveValue('a5');
    const optionValues = await page
      .locator('#paper-size option')
      .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
    expect(optionValues).toEqual(['a5', 'a4', 'b5', 'letter']);

    await fillValidForm(page, {
      school: 'PaperSchool',
      grade: '11J',
      book: 'One, Two, Three',
      name: 'Sokha',
      year: '2025',
    });
    let image = await waitForPreview(page);
    let previousSrc = await image.getAttribute('src');

    for (const testCase of cases) {
      if (testCase.id !== 'a5') {
        await page.locator('#paper-size').selectOption(testCase.id);
        await expect(page.locator('#paper-size')).toHaveValue(testCase.id);
        image = await waitForPreviewUpdate(page, previousSrc);
        previousSrc = await image.getAttribute('src');
      }
      const bytes = await downloadPdf(page);
      const info = await pdfPageSize(bytes);
      expect(info.pageCount).toBe(2);
      for (const size of info.pages) {
        expect(size.width).toBeCloseTo(testCase.widthMm * MM_TO_PT, 1);
        expect(size.height).toBeCloseTo(testCase.heightMm * MM_TO_PT, 1);
      }
      const text = await extractPdfText(bytes);
      for (const expected of ['PaperSchool', 'One', 'Two', 'Three']) {
        expect(text).toContain(expected);
      }
    }
  });
});

test.describe('custom frames', () => {
  test('uploads PNG and JPEG frames, renders in preview/PDF, removes, clears, and stays session-only', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page, {
      school: 'CustomSchool',
      grade: '11J',
      book: 'Math',
      name: 'Sokha',
      year: '2025',
      frame: 'frame-1',
    });
    let image = await waitForPreview(page);
    let previousSrc = await image.getAttribute('src');
    const pngPath = path.resolve('img/frame-2.png');
    const jpegPath = path.resolve('sample-image.jpg');

    await page.locator('#custom-frame-file').setInputFiles(pngPath);
    await expect(page.locator('#border-type')).toHaveValue('custom');
    await expect(page.getByTestId('custom-frame-remove')).toBeVisible();
    await expect(page.locator('#border-type option[value="custom"]')).toContainText('frame-2.png');
    image = await waitForPreviewUpdate(page, previousSrc);
    previousSrc = await image.getAttribute('src');
    expect(previousSrc).toMatch(/^blob:/);
    const pngPdf = await downloadPdf(page);
    expect(await pdfHasImageXObject(pngPdf)).toBe(true);
    expect(await extractPdfText(pngPdf)).toContain('CustomSchool');

    const cacheAfterPng = await cacheContents(page);
    for (const url of cacheAfterPng.urls) {
      expect(url).not.toContain('custom-frame');
    }

    await page.getByTestId('custom-frame-remove').click();
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await expect(page.locator('#border-type option[value="custom"]')).toHaveCount(0);
    await expect(page.getByTestId('custom-frame-remove')).toHaveCount(0);
    await expect(page.locator('#custom-frame-file')).toHaveValue('');
    image = await waitForPreviewUpdate(page, previousSrc);
    previousSrc = await image.getAttribute('src');

    await page.locator('#custom-frame-file').setInputFiles(jpegPath);
    await expect(page.locator('#border-type')).toHaveValue('custom');
    await expect(page.locator('#border-type option[value="custom"]')).toContainText(
      'sample-image.jpg',
    );
    image = await waitForPreviewUpdate(page, previousSrc);
    const customJpegSrc = await image.getAttribute('src');
    const jpegPdf = await downloadPdf(page);
    expect(await pdfHasImageXObject(jpegPdf)).toBe(true);
    expect(await extractPdfText(jpegPdf)).toContain('CustomSchool');

    const userBytes = new Uint8Array(await readFile(jpegPath));
    const cacheAfterJpeg = await cacheContents(page);
    for (const url of cacheAfterJpeg.urls) {
      expect(url).not.toContain('custom-frame');
    }
    const samplePrefix = Array.from(userBytes.slice(0, 32));
    for (const body of cacheAfterJpeg.bodies) {
      expect(body).not.toEqual(samplePrefix);
    }

    await expect
      .poll(async () => page.evaluate(() => localStorage.getItem('cover-maker:form-draft:v1')))
      .not.toBeNull();
    const storedDraft = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
    expect(storedDraft).not.toContain('sample-image.jpg');
    expect(storedDraft).not.toContain('frame-2.png');
    expect(storedDraft).not.toContain('customFrame');
    expect(storedDraft).not.toContain('"frameId":"custom"');

    await page.locator('#paper-size').selectOption('a4');
    await setControlValue(page, '#font-size', 26);
    await setControlValue(page, '#text-gap', 6);
    await setControlValue(page, '#text-color', '#00ff00');
    await waitForPreviewUpdate(page, customJpegSrc);

    await page.getByTestId('clear-button').click();
    await expect(page.locator('#school')).toHaveValue('');
    await expect(page.locator('#paper-size')).toHaveValue('a5');
    await expect(page.locator('#font-size')).toHaveValue('20');
    await expect(page.locator('#text-gap')).toHaveValue('0');
    await expect(page.locator('#text-color')).toHaveValue('#000000');
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await expect(page.locator('#border-type option[value="custom"]')).toHaveCount(0);
    await expect(page.getByTestId('custom-frame-remove')).toHaveCount(0);
    await expect(page.locator('#custom-frame-file')).toHaveValue('');
    expect(await page.getByTestId('cover-preview').count()).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem('cover-maker:form-draft:v1'))).toBeNull();

    await page.reload();
    await expect(page.locator('form.input-form')).toBeVisible();
    await expect(page.locator('#paper-size')).toHaveValue('a5');
    await expect(page.locator('#font-size')).toHaveValue('20');
    await expect(page.locator('#text-gap')).toHaveValue('0');
    await expect(page.locator('#text-color')).toHaveValue('#000000');
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    await expect(page.locator('#border-type option[value="custom"]')).toHaveCount(0);
    expect(await page.getByTestId('cover-preview').count()).toBe(0);

    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.failedRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('rejects SVG, GIF, oversized, corrupt, and MIME-mismatched uploads with accessible Khmer errors', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page, {
      school: 'RejectSchool',
      grade: '11J',
      book: 'Math',
      name: 'Sokha',
      year: '2025',
    });
    const image = await waitForPreview(page);
    const initialSrc = await image.getAttribute('src');
    const frameTwoBytes = await readFile(path.resolve('img/frame-2.png'));

    const invalidUploads: Array<{ name: string; mimeType: string; buffer: Buffer }> = [
      {
        name: 'frame.svg',
        mimeType: 'image/svg+xml',
        buffer: await readFile(path.resolve('img/frame-1.svg')),
      },
      {
        name: 'tiny.gif',
        mimeType: 'image/gif',
        buffer: Buffer.from('GIF89a\x01\x00\x01\x00'),
      },
      {
        name: 'huge.png',
        mimeType: 'image/png',
        buffer: Buffer.alloc(2 * 1024 * 1024 + 1, 0x89),
      },
      {
        name: 'corrupt.png',
        mimeType: 'image/png',
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 1, 2, 3]),
      },
      {
        name: 'mismatch.jpg',
        mimeType: 'image/jpeg',
        buffer: frameTwoBytes,
      },
    ];

    for (const upload of invalidUploads) {
      await page.locator('#custom-frame-file').setInputFiles(upload);
      const error = page.getByTestId('custom-frame-error');
      await expect(error).toBeVisible();
      await expect(error).toHaveAttribute('role', 'alert');
      expect(await error.textContent()).toMatch(/[\u1780-\u17ff]/);
      await expect(page.locator('#custom-frame-file')).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('#border-type')).toHaveValue('frame-1');
      await expect(page.locator('#border-type option[value="custom"]')).toHaveCount(0);
      await expect(page.locator('#custom-frame-file')).toHaveValue('');
    }
    expect(await image.getAttribute('src')).toBe(initialSrc);

    const errorAxe = await new AxeBuilder({ page }).analyze();
    expect(seriousViolations(errorAxe)).toEqual([]);

    // A valid upload and repeated same-file upload succeed after errors.
    await page.locator('#custom-frame-file').setInputFiles({
      name: 'valid.png',
      mimeType: 'image/png',
      buffer: frameTwoBytes,
    });
    await expect(page.locator('#border-type')).toHaveValue('custom');
    await expect(page.getByTestId('custom-frame-error')).toHaveCount(0);
    await waitForPreviewUpdate(page, initialSrc);
    await page.getByTestId('custom-frame-remove').click();
    await expect(page.locator('#border-type')).toHaveValue('frame-1');
    const afterRemoveSrc = await page.getByTestId('cover-preview').getAttribute('src');
    await page.locator('#custom-frame-file').setInputFiles({
      name: 'valid.png',
      mimeType: 'image/png',
      buffer: frameTwoBytes,
    });
    await expect(page.locator('#border-type')).toHaveValue('custom');
    await waitForPreviewUpdate(page, afterRemoveSrc);

    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('malicious custom filename stays inert text and never enters extra DOM or worker paths', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page);
    const image = await waitForPreview(page);
    const initialSrc = await image.getAttribute('src');

    await page.locator('#custom-frame-file').setInputFiles({
      name: '../../<img src=x onerror="window.__pwned=1">.png',
      mimeType: 'image/png',
      buffer: await readFile(path.resolve('img/frame-2.png')),
    });
    await expect(page.locator('#border-type')).toHaveValue('custom');
    await waitForPreviewUpdate(page, initialSrc);
    const optionText = await page.locator('#border-type option[value="custom"]').textContent();
    expect(optionText).toContain('<img src=x');
    expect(optionText).not.toContain('../');
    expect(
      await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned),
    ).toBeUndefined();
    expect(await page.locator('img[src="x"]').count()).toBe(0);
    expect(await page.locator('#app script').count()).toBe(0);
    expect(await page.locator('#app img').count()).toBe(2);
    expect(tracker.dialogs).toEqual([]);

    const bytes = await downloadPdf(page);
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe('%PDF-');
    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });
});
