import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = process.cwd();
const publicDir = path.join(root, 'public');
const iconsDir = path.join(publicDir, 'icons');

function dataUrl(mime: string, buffer: Buffer): string {
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

function iconHtml(logoUrl: string, paddingPercent: number): string {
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

async function renderPng(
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
    await writeFile(filePath, png);
  } finally {
    await page.close();
  }
}

async function main(): Promise<void> {
  const logo = await readFile(path.join(root, 'src/assets/cover-maker-logo.png'));
  const khmerFont = await readFile(path.join(root, 'fonts/KHMMOOL1.ttf'));
  const logoUrl = dataUrl('image/png', logo);
  const khmerUrl = dataUrl('font/ttf', khmerFont);

  await mkdir(iconsDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    await renderPng(
      browser,
      iconHtml(logoUrl, 6),
      128,
      128,
      path.join(root, 'src/assets/cover-maker-logo-header.png'),
    );
    await renderPng(browser, iconHtml(logoUrl, 4), 32, 32, path.join(publicDir, 'favicon-32.png'));
    await renderPng(
      browser,
      iconHtml(logoUrl, 10),
      180,
      180,
      path.join(publicDir, 'apple-touch-icon.png'),
    );
    await renderPng(browser, iconHtml(logoUrl, 8), 192, 192, path.join(iconsDir, 'icon-192.png'));
    await renderPng(browser, iconHtml(logoUrl, 8), 512, 512, path.join(iconsDir, 'icon-512.png'));
    await renderPng(
      browser,
      iconHtml(logoUrl, 22),
      512,
      512,
      path.join(iconsDir, 'icon-maskable-512.png'),
    );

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
    await renderPng(browser, ogHtml, 1200, 630, path.join(publicDir, 'og-image.png'));
  } finally {
    await browser.close();
  }
  console.log(
    'Generated white-background brand icons, header raster, and og-image.png from cover-maker-logo.png',
  );
}

await main();
