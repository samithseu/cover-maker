import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import {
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

interface PdfInspection {
  pageCount: number;
  pages: Array<{ width: number; height: number }>;
  fonts: string[];
  title: string | undefined;
}

async function inspectPdf(bytes: Uint8Array): Promise<PdfInspection> {
  const pdf = await PDFDocument.load(bytes);
  const pages = pdf.getPages().map((page) => page.getSize());
  const fonts = new Set<string>();
  for (const page of pdf.getPages()) {
    const resources = page.node.Resources();
    const fontDict = resources?.lookup(PDFName.of('Font'), PDFDict);
    for (const key of fontDict?.keys() ?? []) {
      const font = fontDict?.lookup(key, PDFDict);
      const baseFont = font?.lookup(PDFName.of('BaseFont'));
      if (baseFont) {
        fonts.add(String(baseFont).replace(/^\//, ''));
      }
    }
  }
  return {
    pageCount: pdf.getPageCount(),
    pages,
    fonts: [...fonts],
    title: pdf.getTitle(),
  };
}

test.describe('PDF output contract', () => {
  test('produces A4 landscape 2-up pages with embedded fonts and text', async ({ page }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    await fillValidForm(page, {
      school: 'Test School',
      grade: '11J',
      book: 'Khmer, Math, Physics',
      name: 'Sokha',
      year: '2025 - 2026',
      frame: 'frame-1',
    });
    await expect(page.locator('#paper-size')).toHaveValue('a5');
    await expect(page.locator('#font-size')).toHaveValue('20');
    await expect(page.locator('#text-gap')).toHaveValue('0');
    await expect(page.locator('#text-color')).toHaveValue('#000000');
    await waitForPreview(page);
    const bytes = await downloadPdf(page);

    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe('%PDF-');
    const info = await inspectPdf(bytes);
    expect(info.pageCount).toBe(2);
    for (const size of info.pages) {
      expect(size.width).toBeCloseTo(841.89, 1);
      expect(size.height).toBeCloseTo(595.28, 1);
    }
    expect(info.title).toBe('Notebook Covers');
    expect(info.fonts.some((font) => font.includes('Inter-Regular'))).toBe(true);
    expect(info.fonts.some((font) => font.includes('Inter-Bold'))).toBe(true);
    expect(info.fonts.some((font) => font.includes('KhmerMool1'))).toBe(true);

    const text = await extractPdfText(bytes);
    for (const expected of [
      'Test School',
      '11J',
      'Khmer',
      'Math',
      'Physics',
      'Sokha',
      '2025 - 2026',
    ]) {
      expect(text).toContain(expected);
    }
    expect(text.split('Test School').length - 1).toBe(3);
    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('pages pair subjects two-up, ignore empty comma segments, and cap at 20 subjects', async ({
    page,
  }) => {
    await gotoApp(page);
    await fillValidForm(page, {
      school: 'Pair Test',
      grade: '12A',
      book: 'OnlyOne',
      name: 'Test',
      year: '2025',
      frame: 'frame-1',
    });
    let image = await waitForPreview(page);
    let src = await image.getAttribute('src');

    const cases: Array<{ book: string; expectedPages: number; expectedPanels: number }> = [
      { book: 'OnlyOne', expectedPages: 1, expectedPanels: 1 },
      { book: 'One, Two', expectedPages: 1, expectedPanels: 2 },
      { book: 'One, Two, Three', expectedPages: 2, expectedPanels: 3 },
      { book: 'A, ,B,', expectedPages: 1, expectedPanels: 2 },
      {
        book: Array.from({ length: 20 }, (_, index) => `Subject${index + 1}`).join(','),
        expectedPages: 10,
        expectedPanels: 20,
      },
    ];

    for (const testCase of cases) {
      await page.locator('#book').fill(testCase.book);
      if (testCase.book !== 'OnlyOne') {
        image = await waitForPreviewUpdate(page, src);
        src = await image.getAttribute('src');
      }
      const bytes = await downloadPdf(page);
      const info = await inspectPdf(bytes);
      expect(info.pageCount).toBe(testCase.expectedPages);
      const text = await extractPdfText(bytes);
      expect(text.split('Pair Test').length - 1).toBe(testCase.expectedPanels);
    }
  });

  test('renders Khmer data with frame 1 SVG and frame 10 PNG', async ({ page }) => {
    await gotoApp(page);
    await fillValidForm(page, { frame: 'frame-1' });
    let image = await waitForPreview(page);
    const frame1Src = await image.getAttribute('src');
    const frame1Bytes = await downloadPdf(page);
    const frame1Info = await inspectPdf(frame1Bytes);
    expect(frame1Info.pageCount).toBe(1);
    expect(frame1Bytes.byteLength).toBeGreaterThan(50_000);

    await page.locator('#border-type').selectOption('frame-10');
    image = await waitForPreviewUpdate(page, frame1Src);
    expect(await image.getAttribute('src')).not.toBe(frame1Src);
    const frame10Bytes = await downloadPdf(page);
    const frame10Info = await inspectPdf(frame10Bytes);
    expect(frame10Info.pageCount).toBe(1);
    expect(frame10Bytes.byteLength).toBeGreaterThan(50_000);
    expect(frame10Info.fonts.some((font) => font.includes('KhmerMool1'))).toBe(true);
  });
});
