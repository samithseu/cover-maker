import type { Page } from '@playwright/test';
import { APP_URL, expect, gotoApp, test, trackPage } from './fixtures';

const DEFAULT_SITE_URL = 'https://samithseu.github.io/cover-maker/';

function siteUrl(): string {
  const url = new URL(process.env.VITE_SITE_URL ?? DEFAULT_SITE_URL);
  url.search = '';
  url.hash = '';
  return url.href.endsWith('/') ? url.href : `${url.href}/`;
}

function pngSize(bytes: Buffer): { width: number; height: number } {
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

async function cornerPixel(page: Page, bytes: Buffer): Promise<number[]> {
  return page.evaluate(async (base64: string) => {
    const binary = atob(base64);
    const encoded = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      encoded[index] = binary.charCodeAt(index);
    }
    const url = URL.createObjectURL(new Blob([encoded], { type: 'image/png' }));
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('Canvas unavailable');
      }
      context.drawImage(image, 0, 0);
      return Array.from(context.getImageData(0, 0, 1, 1).data);
    } finally {
      URL.revokeObjectURL(url);
    }
  }, bytes.toString('base64'));
}

test.describe('SEO, social metadata, and brand assets', () => {
  test('publishes complete metadata, author attribution, and non-executable JSON-LD', async ({
    page,
  }) => {
    const tracker = trackPage(page);
    await gotoApp(page);
    const expectedSite = siteUrl();

    await expect(page.locator('html')).toHaveAttribute('lang', 'km');
    const title = await page.title();
    expect(title.length).toBeGreaterThanOrEqual(30);
    expect(title.length).toBeLessThanOrEqual(70);
    expect(title).toContain('កម្មវិធីធ្វើក្របសៀវភៅសរសេរ');
    expect(title).toContain('Cover Maker');

    const description = await page.locator('meta[name="description"]').getAttribute('content');
    expect(description).toBeTruthy();
    expect((description ?? '').length).toBeGreaterThanOrEqual(80);
    expect((description ?? '').length).toBeLessThanOrEqual(160);

    await expect(page.locator('meta[name="author"]')).toHaveAttribute('content', 'Samith Seu');
    await expect(page.locator('link[rel="author"]')).toHaveAttribute('href', 'https://samith.dev/');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'index,follow,max-image-preview:large',
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', expectedSite);

    const ogImage = new URL('og-image.png', expectedSite).href;
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', expectedSite);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', ogImage);
    await expect(page.locator('meta[property="og:image:secure_url"]')).toHaveAttribute(
      'content',
      ogImage,
    );
    await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute(
      'content',
      'image/png',
    );
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute(
      'content',
      '1200',
    );
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute(
      'content',
      '630',
    );
    expect(
      await page.locator('meta[property="og:image:alt"]').getAttribute('content'),
    ).toBeTruthy();
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image',
    );
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', ogImage);
    expect(
      await page.locator('meta[name="twitter:image:alt"]').getAttribute('content'),
    ).toBeTruthy();

    const themeColors = await page.locator('meta[name="theme-color"]').evaluateAll((metas) =>
      metas.map((meta) => ({
        content: meta.getAttribute('content'),
        media: meta.getAttribute('media'),
      })),
    );
    expect(themeColors).toHaveLength(2);
    expect(themeColors).toEqual(
      expect.arrayContaining([
        { content: '#f3f4f6', media: '(prefers-color-scheme: light)' },
        { content: '#0b1220', media: '(prefers-color-scheme: dark)' },
      ]),
    );
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
      'content',
      'light dark',
    );

    await expect(page.locator('.author-credit')).toHaveCount(0);
    expect(await page.locator('#app a').count()).toBe(0);
    const appText = await page.locator('#app').innerText();
    expect(appText).not.toContain('samith.dev');
    expect(appText).not.toContain('Samith Seu');

    const inlineScripts = await page.evaluate(() =>
      Array.from(document.querySelectorAll('script:not([src])')).map((script) => ({
        type: script.getAttribute('type'),
        text: script.textContent ?? '',
      })),
    );
    expect(inlineScripts).toHaveLength(1);
    expect(inlineScripts[0]?.type).toBe('application/ld+json');
    const structured = JSON.parse(inlineScripts[0]?.text ?? '{}') as Record<string, unknown>;
    expect(structured['@context']).toBe('https://schema.org');
    expect(structured['@type']).toBe('WebApplication');
    expect(structured.name).toBe('Cover Maker');
    expect(structured.url).toBe(expectedSite);
    expect(structured.image).toBe(ogImage);
    expect(structured.inLanguage).toBe('km');
    expect(structured.isAccessibleForFree).toBe(true);
    expect(structured.offers).toMatchObject({ '@type': 'Offer', price: '0' });
    expect(structured.author).toMatchObject({
      '@type': 'Person',
      name: 'Samith Seu',
      url: 'https://samith.dev/',
    });
    expect(structured.creator).toMatchObject({
      '@type': 'Person',
      name: 'Samith Seu',
      url: 'https://samith.dev/',
    });

    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      'href',
      `${new URL(expectedSite).pathname}manifest.webmanifest`,
    );
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);

    expect(tracker.externalRequests).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
  });

  test('serves the OG image, favicons, manifest, robots, sitemap, and crawlable fallback', async ({
    page,
    request,
  }) => {
    const expectedSite = siteUrl();
    const htmlResponse = await request.get(APP_URL);
    expect(htmlResponse.ok()).toBe(true);
    const html = await htmlResponse.text();
    const noscript = html.match(/<noscript>([\s\S]*?)<\/noscript>/i)?.[1] ?? '';
    expect(noscript).toContain('កម្មវិធីធ្វើក្របសៀវភៅសរសេរ');
    expect(noscript).not.toMatch(/samith\.dev|Samith Seu/i);
    expect(html).not.toMatch(/<style\b/i);
    expect(html).not.toMatch(/\sstyle\s*=/i);
    expect(html).not.toMatch(/<a\b[^>]*href="https?:\/\//i);
    await gotoApp(page);

    const ogResponse = await request.get(new URL('og-image.png', APP_URL).href);
    expect(ogResponse.status()).toBe(200);
    expect(ogResponse.headers()['content-type']).toContain('image/png');
    const ogBytes = await ogResponse.body();
    expect(pngSize(ogBytes)).toEqual({ width: 1200, height: 630 });
    expect(ogBytes.byteLength).toBeLessThanOrEqual(300 * 1024);
    expect(await cornerPixel(page, ogBytes)).toEqual([255, 255, 255, 255]);

    const pngLinks = await page.locator('link[rel="icon"]').evaluateAll((links) =>
      links.map((link) => ({
        href: new URL((link as HTMLLinkElement).href).href,
        type: link.getAttribute('type'),
      })),
    );
    expect(pngLinks.length).toBeGreaterThanOrEqual(2);
    expect(pngLinks.every((link) => link.type === 'image/png')).toBe(true);
    for (const link of pngLinks) {
      const response = await request.get(link.href);
      expect(response.status()).toBe(200);
      expect(await cornerPixel(page, await response.body())).toEqual([255, 255, 255, 255]);
    }
    const appleHref = await page
      .locator('link[rel="apple-touch-icon"]')
      .evaluate((link) => (link as HTMLLinkElement).href);
    const appleResponse = await request.get(appleHref);
    expect(appleResponse.status()).toBe(200);
    const appleBytes = await appleResponse.body();
    expect(pngSize(appleBytes)).toEqual({ width: 180, height: 180 });
    expect(await cornerPixel(page, appleBytes)).toEqual([255, 255, 255, 255]);

    const manifestHref = await page
      .locator('link[rel="manifest"]')
      .evaluate((link) => (link as HTMLLinkElement).href);
    const manifestResponse = await request.get(manifestHref);
    expect(manifestResponse.status()).toBe(200);
    const manifest = (await manifestResponse.json()) as {
      name?: string;
      icons?: Array<{ src: string; sizes: string; purpose?: string }>;
    };
    expect(manifest.name).toBe('Cover Maker');
    expect(manifest.icons?.length).toBeGreaterThanOrEqual(3);
    expect(manifest.icons?.some((icon) => icon.purpose === 'maskable')).toBe(true);
    for (const icon of manifest.icons ?? []) {
      const iconUrl = new URL(icon.src, manifestHref).href;
      const iconResponse = await request.get(iconUrl);
      expect(iconResponse.status()).toBe(200);
      const iconBytes = await iconResponse.body();
      const size = icon.sizes.split('x');
      expect(pngSize(iconBytes)).toEqual({
        width: Number(size[0]),
        height: Number(size[1]),
      });
      expect(await cornerPixel(page, iconBytes)).toEqual([255, 255, 255, 255]);
    }

    const robotsResponse = await request.get(new URL('robots.txt', APP_URL).href);
    expect(robotsResponse.status()).toBe(200);
    const robots = await robotsResponse.text();
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain(`Sitemap: ${expectedSite}sitemap.xml`);

    const sitemapResponse = await request.get(new URL('sitemap.xml', APP_URL).href);
    expect(sitemapResponse.status()).toBe(200);
    expect(await sitemapResponse.text()).toContain(`<loc>${expectedSite}</loc>`);

    const headerIcon = page.locator('.header-icon');
    await expect(headerIcon).toHaveAttribute('alt', '');
    await expect(headerIcon).toHaveAttribute('aria-hidden', 'true');
    await expect(headerIcon).toHaveAttribute('src', /cover-maker-logo-header-.*\.png/);
    await expect
      .poll(() => headerIcon.evaluate((image) => (image as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  });
});
