import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';
import {
  APP_TITLE_KHMER,
  AUTHOR_NAME,
  AUTHOR_URL,
  CSP_CONTENT,
  REFERRER_POLICY,
  SITE_DESCRIPTION,
  SITE_NAME,
} from '../config/site';
import { resolveBasePath } from '../lib/basePath';
import { resolveSiteUrl } from '../lib/siteUrl';

export function structuredData(siteUrl: string) {
  const person = { '@type': 'Person', name: AUTHOR_NAME, url: AUTHOR_URL };
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SITE_NAME,
    alternateName: APP_TITLE_KHMER,
    url: siteUrl,
    description: SITE_DESCRIPTION,
    applicationCategory: 'DesignApplication',
    operatingSystem: 'Any (modern browser)',
    browserRequirements: 'Requires JavaScript and WebAssembly',
    inLanguage: 'km',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    image: new URL('og-image.png', siteUrl).href,
    author: person,
    creator: person,
    featureList: [
      'Khmer notebook cover editor',
      'A5, A4, B5 and Letter paper sizes',
      'Built-in and custom PNG/JPEG frames',
      'Text size, line spacing and color controls',
      'Client-side PDF export',
      'Works in the browser without uploading data',
    ],
  };
}

export function renderRobotsTxt(siteUrl: string): string {
  return `User-agent: *\nAllow: /\nSitemap: ${siteUrl}sitemap.xml\n`;
}

export function renderSitemapXml(siteUrl: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    `  <url><loc>${siteUrl.replaceAll('&', '&amp;')}</loc></url>\n` +
    '</urlset>\n'
  );
}

export async function writeSeoFiles(outDir: string, siteUrl: string): Promise<void> {
  await Promise.all([
    writeFile(path.join(outDir, 'robots.txt'), renderRobotsTxt(siteUrl), 'utf8'),
    writeFile(path.join(outDir, 'sitemap.xml'), renderSitemapXml(siteUrl), 'utf8'),
  ]);
}

export function productionMetaPlugin(): Plugin {
  const siteUrl = resolveSiteUrl(process.env.VITE_SITE_URL);
  const base = resolveBasePath(process.env.VITE_BASE_PATH);
  const ogImageUrl = new URL('og-image.png', siteUrl).href;
  const securityMeta = [
    `<meta http-equiv="Content-Security-Policy" content="${CSP_CONTENT}" />`,
    `<meta name="referrer" content="${REFERRER_POLICY}" />`,
  ];
  const seoMeta = [
    `<link rel="canonical" href="${siteUrl}" />`,
    `<meta property="og:url" content="${siteUrl}" />`,
    `<meta property="og:image" content="${ogImageUrl}" />`,
    `<meta property="og:image:secure_url" content="${ogImageUrl}" />`,
    `<meta name="twitter:image" content="${ogImageUrl}" />`,
  ];
  const jsonLd = JSON.stringify(structuredData(siteUrl)).replace(/</g, '\\u003c');
  let outDir = path.resolve('dist');

  return {
    name: 'cover-maker-production-meta',
    apply: 'build' as const,
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml(html: string) {
      const prepared = html.replaceAll('%BASE_URL%', base);
      const meta = [
        ...securityMeta,
        ...seoMeta,
        `<script type="application/ld+json">${jsonLd}</script>`,
      ].join('\n    ');
      return prepared.replace('</head>', `    ${meta}\n  </head>`);
    },
    async writeBundle() {
      await writeSeoFiles(outDir, siteUrl);
    },
  };
}
