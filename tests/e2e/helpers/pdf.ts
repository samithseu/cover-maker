import type { Page } from '@playwright/test';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';

export const MM_TO_PT = 72 / 25.4;

export interface PdfInspection {
  pageCount: number;
  pages: Array<{ width: number; height: number }>;
  fonts: string[];
  title: string | undefined;
}

export async function inspectPdf(bytes: Uint8Array): Promise<PdfInspection> {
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

export async function pdfPageSize(bytes: Uint8Array): Promise<{
  pageCount: number;
  pages: Array<{ width: number; height: number }>;
}> {
  const pdf = await PDFDocument.load(bytes);
  return {
    pageCount: pdf.getPageCount(),
    pages: pdf.getPages().map((page) => page.getSize()),
  };
}

export interface PdfTextItem {
  str: string;
  transform: number[];
  height: number;
}

export async function pdfTextItems(bytes: Uint8Array, pageNumber = 1): Promise<PdfTextItem[]> {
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

export async function pdfHasClipOperator(bytes: Uint8Array, pageNumber = 1): Promise<boolean> {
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

export async function rightHalfIsBlank(page: Page): Promise<boolean> {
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

export async function pdfHasImageXObject(bytes: Uint8Array, pageNumber = 1): Promise<boolean> {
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

export async function pdfHasFillColor(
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
