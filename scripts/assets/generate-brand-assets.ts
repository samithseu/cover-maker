import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import {
  BRAND_HEADER_ICON_SPEC,
  BRAND_ICON_SPECS,
  BRAND_KHMER_FONT,
  BRAND_LOGO_SOURCE,
  OG_IMAGE_SPEC,
  type BrandIconSpec,
} from '../config/assets';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function dataUrl(mime: string, buffer: Buffer): string {
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

export function iconHtml(logoUrl: string, paddingPercent: number): string {
  const contentPercent = 100 - paddingPercent * 2;
  return `<!doctype html>
<html>
  <head>
    <style>
      html, body {
        margin: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: #ffffff;
      }
      body {
        display: flex;
        align-items: center;
        justify-content: center;
      }
      img {
        display: block;
        width: ${contentPercent}%;
        height: auto;
        max-height: ${contentPercent}%;
        object-fit: contain;
      }
    </style>
  </head>
  <body><img src="${logoUrl}" alt="" /></body>
</html>`;
}

export async function renderPng(
  browser: Awaited<ReturnType<typeof chromium.launch>>,
  html: string,
  width: number,
  height: number,
  filePath: string,
): Promise<void> {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  try {
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const png = await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width, height },
    });
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, png);
  } finally {
    await page.close();
  }
}

async function renderIconSpec(
  browser: Awaited<ReturnType<typeof chromium.launch>>,
  logoUrl: string,
  spec: BrandIconSpec,
  root: string,
): Promise<void> {
  await renderPng(
    browser,
    iconHtml(logoUrl, spec.logoPaddingPercent),
    spec.width,
    spec.height,
    path.join(root, spec.outputPath),
  );
}

export async function generateBrandAssets(root: string = projectRoot): Promise<void> {
  const logo = await readFile(path.join(root, BRAND_LOGO_SOURCE));
  const khmerFont = await readFile(path.join(root, BRAND_KHMER_FONT));
  const logoUrl = dataUrl('image/png', logo);
  const khmerUrl = dataUrl('font/ttf', khmerFont);

  const browser = await chromium.launch({ headless: true });
  try {
    await renderIconSpec(browser, logoUrl, BRAND_HEADER_ICON_SPEC, root);
    for (const spec of BRAND_ICON_SPECS) {
      await renderIconSpec(browser, logoUrl, spec, root);
    }

    const ogHtml = `<!doctype html>
<html lang="km">
  <head>
    <style>
      @font-face {
        font-family: 'Khmer Mool1';
        src: url('${khmerUrl}') format('truetype');
        font-weight: 400;
        font-display: block;
      }
      html, body {
        margin: 0;
        width: 1200px;
        height: 630px;
        overflow: hidden;
        background: #ffffff;
      }
      body {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 44px;
        padding: 56px 72px;
        box-sizing: border-box;
      }
      img {
        display: block;
        width: 208px;
        height: auto;
      }
      h1 {
        margin: 0;
        font-family: 'Khmer Mool1', sans-serif;
        font-size: 54px;
        font-weight: 400;
        line-height: 1.35;
        color: #123566;
        text-align: center;
        white-space: nowrap;
      }
    </style>
  </head>
  <body>
    <img src="${logoUrl}" alt="" />
    <h1>កម្មវិធីធ្វើក្របសៀវភៅសរសេរ</h1>
  </body>
</html>`;
    await renderPng(
      browser,
      ogHtml,
      OG_IMAGE_SPEC.width,
      OG_IMAGE_SPEC.height,
      path.join(root, OG_IMAGE_SPEC.outputPath),
    );
  } finally {
    await browser.close();
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : undefined;

if (invokedPath === import.meta.url) {
  await generateBrandAssets();
  console.log(
    'Generated white-background brand icons, header raster, and og-image.png from cover-maker-logo.png',
  );
}
