import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { defineConfig, lazyPlugins } from 'vite-plus';
import vue from '@vitejs/plugin-vue';
import { serviceWorkerPlugin } from './scripts/service-worker';

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const DEFAULT_SITE_URL = 'https://samithseu.github.io/cover-maker/';
const SITE_DESCRIPTION =
  'បង្កើតក្របសៀវភៅសរសេរជាភាសាខ្មែរ (A5, A4, B5, Letter) ជាមួយស៊ុមផ្ទាល់ខ្លួន និងទាញយក PDF ដោយឥតគិតថ្លៃ ក្នុងកម្មវិធីរុករករបស់អ្នក។';
const AUTHOR_NAME = 'Samith Seu';
const AUTHOR_URL = 'https://samith.dev/';
const basePath = process.env.VITE_BASE_PATH ?? '/cover-maker/';

function resolveSiteUrl(raw?: string): string {
  const value = (raw ?? DEFAULT_SITE_URL).trim();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid VITE_SITE_URL: ${value}`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`VITE_SITE_URL must use http or https: ${value}`);
  }
  url.search = '';
  url.hash = '';
  const href = url.href;
  return href.endsWith('/') ? href : `${href}/`;
}

function structuredData(siteUrl: string) {
  const person = { '@type': 'Person', name: AUTHOR_NAME, url: AUTHOR_URL };
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Cover Maker',
    alternateName: 'កម្មវិធីធ្វើក្របសៀវភៅសរសេរ',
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

function productionMetaPlugin() {
  const siteUrl = resolveSiteUrl(process.env.VITE_SITE_URL);
  const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
  const ogImageUrl = new URL('og-image.png', siteUrl).href;
  const securityMeta = [
    `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
    '<meta name="referrer" content="strict-origin-when-cross-origin" />',
  ];
  const seoMeta = [
    `<link rel="canonical" href="${siteUrl}" />`,
    `<meta property="og:url" content="${siteUrl}" />`,
    `<meta property="og:image" content="${ogImageUrl}" />`,
    `<meta property="og:image:secure_url" content="${ogImageUrl}" />`,
    `<meta name="twitter:image" content="${ogImageUrl}" />`,
  ];
  const jsonLd = JSON.stringify(structuredData(siteUrl)).replace(/</g, '\\u003c');
  const robotsTxt = `User-agent: *\nAllow: /\nSitemap: ${siteUrl}sitemap.xml\n`;
  const sitemapXml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    `  <url><loc>${siteUrl.replaceAll('&', '&amp;')}</loc></url>\n` +
    '</urlset>\n';

  return {
    name: 'cover-maker-production-meta',
    apply: 'build' as const,
    transformIndexHtml(html: string) {
      const prepared = html.replaceAll('%BASE_URL%', base);
      const meta = [
        ...securityMeta,
        ...seoMeta,
        `<script type="application/ld+json">${jsonLd}</script>`,
      ].join('\n    ');
      return prepared.replace('</head>', `    ${meta}\n  </head>`);
    },
    async writeBundle(options: { dir?: string; file?: string }) {
      const outDir = path.resolve(options.dir ?? 'dist');
      await Promise.all([
        writeFile(path.join(outDir, 'robots.txt'), robotsTxt, 'utf8'),
        writeFile(path.join(outDir, 'sitemap.xml'), sitemapXml, 'utf8'),
      ]);
    },
  };
}

const ignoredPaths = [
  'dist/**',
  'node_modules/**',
  'graphify-out/**',
  'playwright-report/**',
  'test-results/**',
  'fonts/**',
  'img/**',
  '**/*.png',
  '**/*.jpg',
  '**/*.ttf',
  '**/*.wasm',
];

export default defineConfig({
  fmt: {
    singleQuote: true,
    ignorePatterns: ignoredPaths,
  },
  lint: {
    plugins: ['eslint', 'typescript', 'vue', 'oxc'],
    categories: {
      correctness: 'error',
    },
    env: {
      builtin: true,
    },
    ignorePatterns: [...ignoredPaths, 'vue.js', 'script.js', 'style.css'],
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'typescript/no-explicit-any': 'error',
      'vite-plus/prefer-vite-plus-imports': 'error',
    },
    overrides: [
      {
        files: ['src/**/*.{ts,vue}'],
        env: {
          browser: true,
        },
      },
      {
        files: ['vite.config.ts', 'playwright.config.ts', 'scripts/**/*.ts', 'tests/**/*.ts'],
        env: {
          node: true,
        },
      },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [
      {
        name: 'vite-plus',
        specifier: 'vite-plus/oxlint-plugin',
      },
    ],
  },
  base: basePath,
  plugins: lazyPlugins(() => [vue(), productionMetaPlugin(), serviceWorkerPlugin()]),
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
});
