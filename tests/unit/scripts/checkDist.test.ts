import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  collectServiceWorkerAssets,
  renderServiceWorker,
} from '../../../scripts/build/serviceWorker';
import {
  renderRobotsTxt,
  renderSitemapXml,
  structuredData,
} from '../../../scripts/build/productionMeta';
import { DIST_PNG_SPECS, MANIFEST_ICON_SPECS, MANIFEST_NAME } from '../../../scripts/config/assets';
import { APP_TITLE_KHMER, CSP_CONTENT, SITE_DESCRIPTION } from '../../../scripts/config/site';
import { formatDistCheckSuccess, runDistChecks } from '../../../scripts/verify/checkDist';

const tempRoots: string[] = [];

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function pngHeader(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

function makeIndexHtml(basePath: string, siteUrl: string): string {
  const title = `${APP_TITLE_KHMER} | Cover Maker`;
  const ogImageUrl = `${siteUrl}og-image.png`;
  const jsonLd = JSON.stringify(structuredData(siteUrl)).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="km">
  <head>
    <meta charset="UTF-8" />
    <title>${title}</title>
    <meta content="${SITE_DESCRIPTION}" name="description" />
    <meta name="author" content="Samith Seu" />
    <link rel="author" href="https://samith.dev/" />
    <meta name="robots" content="index,follow,max-image-preview:large" />
    <meta name="application-name" content="Cover Maker" />
    <meta name="color-scheme" content="light dark" />
    <meta name="theme-color" content="#f3f4f6" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#0b1220" media="(prefers-color-scheme: dark)" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Cover Maker" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${SITE_DESCRIPTION}" />
    <meta property="og:locale" content="km_KH" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:alt" content="${title}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${SITE_DESCRIPTION}" />
    <meta name="twitter:image:alt" content="${title}" />
    <meta content="${CSP_CONTENT}" http-equiv="Content-Security-Policy" />
    <meta content="strict-origin-when-cross-origin" name="referrer" />
    <link rel="canonical" href="${siteUrl}" />
    <meta property="og:url" content="${siteUrl}" />
    <meta property="og:image" content="${ogImageUrl}" />
    <meta property="og:image:secure_url" content="${ogImageUrl}" />
    <meta name="twitter:image" content="${ogImageUrl}" />
    <link rel="icon" type="image/png" sizes="32x32" href="${basePath}favicon-32.png" />
    <link rel="icon" type="image/png" sizes="192x192" href="${basePath}icons/icon-192.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="${basePath}apple-touch-icon.png" />
    <link rel="manifest" href="${basePath}manifest.webmanifest" />
    <link rel="stylesheet" href="${basePath}assets/index-bbbbbbbb.css" />
    <script src="${basePath}assets/index-aaaaaaaa.js" type="module"></script>
    <script type="application/ld+json">${jsonLd}</script>
  </head>
  <body>
    <noscript><h1>${APP_TITLE_KHMER}</h1></noscript>
    <div id="app"></div>
  </body>
</html>`;
}

interface Fixture {
  root: string;
  distDir: string;
  basePath: string;
  siteUrl: string;
}

async function createValidFixture(): Promise<Fixture> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cover-maker-dist-'));
  tempRoots.push(root);
  const distDir = path.join(root, 'dist');
  const basePath = '/cover-maker/';
  const siteUrl = 'https://example.com/';
  await mkdir(path.join(root, 'src'), { recursive: true });
  await mkdir(path.join(distDir, 'assets'), { recursive: true });
  await mkdir(path.join(distDir, 'icons'), { recursive: true });
  await writeFile(path.join(root, 'src/main.ts'), 'console.log("ok");\n');
  await writeFile(path.join(root, 'index.html'), '<!doctype html><html><body></body></html>');
  await writeFile(path.join(distDir, '.nojekyll'), '');
  await writeFile(path.join(distDir, 'robots.txt'), renderRobotsTxt(siteUrl));
  await writeFile(path.join(distDir, 'sitemap.xml'), renderSitemapXml(siteUrl));
  await writeFile(
    path.join(distDir, 'manifest.webmanifest'),
    JSON.stringify({
      name: MANIFEST_NAME,
      short_name: MANIFEST_NAME,
      lang: 'km',
      start_url: './',
      scope: './',
      display: 'standalone',
      icons: MANIFEST_ICON_SPECS.map((icon) => ({
        src: icon.src,
        sizes: icon.sizes,
        type: icon.type,
        purpose: icon.purpose,
      })),
    }),
  );
  for (const spec of DIST_PNG_SPECS) {
    await writeFile(path.join(distDir, spec.distPath), pngHeader(spec.width, spec.height));
  }
  await writeFile(path.join(distDir, 'assets/index-aaaaaaaa.js'), 'console.log("cover-maker");\n');
  await writeFile(path.join(distDir, 'assets/index-bbbbbbbb.css'), 'body { color: #000; }\n');
  await writeFile(
    path.join(distDir, 'assets/compiler.worker-bbbbbbbb.js'),
    'self.addEventListener("message", () => {});\n',
  );
  await writeFile(path.join(distDir, 'assets/renderer-cccccccc.js'), 'export {};\n');
  await writeFile(
    path.join(distDir, 'assets/typst_ts_web_compiler_bg.wasm'),
    Buffer.alloc(1_000_001),
  );
  await writeFile(
    path.join(distDir, 'assets/typst_ts_renderer_bg.wasm'),
    Buffer.from([0x00, 0x61, 0x73, 0x6d]),
  );
  const html = makeIndexHtml(basePath, siteUrl);
  await writeFile(path.join(distDir, 'index.html'), html);
  const sw = await renderServiceWorkerFromFixture(distDir, basePath);
  await writeFile(path.join(distDir, 'sw.js'), sw);
  return { root, distDir, basePath, siteUrl };
}

async function renderServiceWorkerFromFixture(distDir: string, basePath: string): Promise<string> {
  const assets = await collectServiceWorkerAssets(distDir, basePath);
  return renderServiceWorker({
    buildId: assets.buildId,
    basePath,
    immutableAssets: assets.immutableAssets,
    publicAssets: assets.publicAssets,
  });
}

function checksFor(fixture: Fixture) {
  return runDistChecks({
    root: fixture.root,
    basePath: fixture.basePath,
    siteUrl: fixture.siteUrl,
  });
}

async function mutateFile(filePath: string, mutate: (text: string) => string): Promise<void> {
  const current = await readFile(filePath, 'utf8');
  await writeFile(filePath, mutate(current), 'utf8');
}

describe('verification checkDist CLI logic', () => {
  it('passes a complete valid dist fixture and reports raw/gzip/headroom budgets', async () => {
    const fixture = await createValidFixture();
    const result = await checksFor(fixture);
    expect(result.errors).toEqual([]);
    expect(result.stats.initial).toMatchObject({
      budgetBytes: 42 * 1024,
      measuredBytes: result.stats.initial?.gzipBytes,
    });
    expect(result.stats.compilerWorker?.budgetBytes).toBe(36 * 1024);
    expect(result.stats.rendererChunk?.budgetBytes).toBe(8 * 1024);
    expect(result.stats.serviceWorker?.budgetBytes).toBe(8 * 1024);
    expect(result.stats.ogImage?.budgetBytes).toBe(300 * 1024);
    expect(result.stats.wasmAssets).toBe(2);
    const summary = formatDistCheckSuccess(result.stats);
    expect(summary).toContain('Initial JS+CSS');
    expect(summary).toContain('Compiler worker');
    expect(summary).toContain('Renderer chunk');
    expect(summary).toContain('Service worker');
    expect(summary).toContain('OG image');
    expect(summary).toContain('raw /');
    expect(summary).toContain('gzip');
    expect(summary).toContain('headroom');
    expect(summary).toContain('exact SW render/allowlist');
  });

  it('returns accumulated errors instead of throwing for missing dist or invalid site URL', async () => {
    const missingRoot = await mkdtemp(path.join(os.tmpdir(), 'cover-maker-missing-'));
    tempRoots.push(missingRoot);
    const missing = await runDistChecks({ root: missingRoot });
    expect(missing.errors).toContain('dist/ does not exist. Run `npm run build` first.');

    const fixture = await createValidFixture();
    const invalid = await runDistChecks({
      root: fixture.root,
      basePath: fixture.basePath,
      siteUrl: 'ftp://example.com',
    });
    expect(invalid.errors.some((error) => error.includes('must use http or https'))).toBe(true);
  });

  it('detects duplicate CSP metas/directives and forbidden single-quoted tokens', async () => {
    const fixture = await createValidFixture();
    const indexPath = path.join(fixture.distDir, 'index.html');
    await mutateFile(indexPath, (text) =>
      text
        .replace("style-src 'self'", "style-src 'self'; style-src 'self'")
        .replace(
          '</head>',
          '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'" /></head>',
        ),
    );
    const duplicate = await checksFor(fixture);
    expect(duplicate.errors).toContain('Duplicate CSP directive: style-src');
    expect(
      duplicate.errors.some((error) => error.includes('Duplicate Content-Security-Policy')),
    ).toBe(true);

    const second = await createValidFixture();
    await mutateFile(path.join(second.distDir, 'index.html'), (text) =>
      text.replace("'wasm-unsafe-eval'", "'unsafe-inline'"),
    );
    const forbidden = await checksFor(second);
    expect(
      forbidden.errors.some((error) => error.includes("includes forbidden token: 'unsafe-inline'")),
    ).toBe(true);
  });

  it('detects inline styles, handlers, javascript URLs, srcset, refresher, and external form actions', async () => {
    const fixture = await createValidFixture();
    await mutateFile(path.join(fixture.distDir, 'index.html'), (text) =>
      text.replace(
        '<div id="app"></div>',
        `<div id="app" style="color:red" onclick="alert(1)"></div>
         <a href="javascript:alert(1)">x</a>
         <img src="${fixture.basePath}favicon-32.png" srcset="https://evil.example/x.png 2x" />
         <meta http-equiv="refresh" content="0" />
         <form action="https://evil.example/post"></form>`,
      ),
    );
    const result = await checksFor(fixture);
    expect(result.errors.some((error) => error.includes('inline style attribute'))).toBe(true);
    expect(result.errors.some((error) => error.includes('inline event handler'))).toBe(true);
    expect(result.errors.some((error) => error.includes('javascript:'))).toBe(true);
    expect(result.errors.some((error) => error.includes('srcset'))).toBe(true);
    expect(result.errors.some((error) => error.includes('meta refresh'))).toBe(true);
    expect(result.errors.some((error) => error.includes('External form action'))).toBe(true);
  });

  it('detects asset traversal/missing files and malformed manifest icons', async () => {
    const fixture = await createValidFixture();
    await mutateFile(path.join(fixture.distDir, 'index.html'), (text) =>
      text.replace(
        '</body>',
        `<img src="${fixture.basePath}../secret.png" /><script src="${fixture.basePath}assets/missing-12345678.js"></script></body>`,
      ),
    );
    const manifestPath = path.join(fixture.distDir, 'manifest.webmanifest');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
      icons: Array<Record<string, string>>;
    };
    manifest.icons[0]!.purpose = 'bad';
    manifest.icons[1]!.type = 'image/svg+xml';
    manifest.icons.push({
      src: '../escape.png',
      sizes: '10x10',
      type: 'image/png',
      purpose: 'any',
    });
    manifest.icons[2]!.sizes = 'not-a-size';
    await writeFile(manifestPath, JSON.stringify(manifest), 'utf8');
    const result = await checksFor(fixture);
    expect(result.errors.some((error) => error.includes('escapes dist'))).toBe(true);
    expect(result.errors.some((error) => error.includes('missing'))).toBe(true);
    expect(result.errors.some((error) => error.includes('invalid purpose'))).toBe(true);
    expect(result.errors.some((error) => error.includes('type image/png'))).toBe(true);
    expect(result.errors.some((error) => error.includes('invalid sizes'))).toBe(true);
    expect(
      result.errors.some((error) => error.includes('Manifest icon escapes dist directory')),
    ).toBe(true);
  });

  it('detects service worker render drift, allowlist issues, and syntax errors', async () => {
    const fixture = await createValidFixture();
    await mutateFile(path.join(fixture.distDir, 'sw.js'), (text) => `${text}\n// drifted\n`);
    const drift = await checksFor(fixture);
    expect(
      drift.errors.some((error) =>
        error.includes('does not match renderServiceWorker(collectServiceWorkerAssets'),
      ),
    ).toBe(true);

    const broken = await createValidFixture();
    await writeFile(path.join(broken.distDir, 'sw.js'), 'self.addEventListener(', 'utf8');
    const syntax = await checksFor(broken);
    expect(syntax.errors.some((error) => error.includes('failed to parse'))).toBe(true);
    expect(
      syntax.errors.some((error) => error.includes('does not match renderServiceWorker')),
    ).toBe(true);
  });

  it('detects CSS external urls/@import, dist scan issues, and stray/secret files', async () => {
    const fixture = await createValidFixture();
    await mutateFile(
      path.join(fixture.distDir, 'assets/index-bbbbbbbb.css'),
      (text) =>
        `${text}@import "//evil.example/a.css"; .x { background: url(https://evil.example/x.png); }\n`,
    );
    await writeFile(
      path.join(fixture.distDir, 'assets/extra-12345678.js'),
      "const token = 'unsafe-inline'; eval('x'); new Function('y');\n",
    );
    await writeFile(
      path.join(fixture.distDir, 'extra.json'),
      JSON.stringify({ url: 'https://evil.example/data.json' }),
    );
    await writeFile(
      path.join(fixture.distDir, 'evil.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png" /></svg>',
    );
    await writeFile(path.join(fixture.distDir, 'main.js.map'), '{}');
    await writeFile(path.join(fixture.distDir, '.env'), 'SECRET=1');
    await writeFile(path.join(fixture.distDir, 'vue.js'), 'legacy');
    const result = await checksFor(fixture);
    expect(result.errors.some((error) => error.includes('CSS @import'))).toBe(true);
    expect(result.errors.some((error) => error.includes('External CSS url()'))).toBe(true);
    expect(result.errors.some((error) => error.includes('Forbidden CSP token'))).toBe(true);
    expect(result.errors.some((error) => error.includes('eval/Function'))).toBe(true);
    expect(result.errors.some((error) => error.includes('Unexpected external URL string'))).toBe(
      true,
    );
    expect(result.errors.some((error) => error.includes('Source map file'))).toBe(true);
    expect(result.errors.some((error) => error.includes('Stray hidden file'))).toBe(true);
    expect(result.errors.some((error) => error.includes('Potential secret file'))).toBe(true);
    expect(result.errors.some((error) => error.includes('Legacy file found in dist'))).toBe(true);
  });

  it('detects malformed robots/sitemap structure', async () => {
    const fixture = await createValidFixture();
    await writeFile(path.join(fixture.distDir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
    await writeFile(
      path.join(fixture.distDir, 'sitemap.xml'),
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://example.com/</loc>\n</urlset>\n',
    );
    const result = await checksFor(fixture);
    expect(result.errors.some((error) => error.includes('Allow: /'))).toBe(true);
    expect(result.errors.some((error) => error.includes('robots.txt does not match'))).toBe(true);
    expect(result.errors.some((error) => error.includes('balanced <url>'))).toBe(true);
    expect(result.errors.some((error) => error.includes('sitemap.xml does not match'))).toBe(true);
  });

  it('scans authored source binary-safely and catches forbidden patterns and legacy files', async () => {
    const fixture = await createValidFixture();
    await writeFile(
      path.join(fixture.root, 'src/bad.ts'),
      'const html = \'<div v-html="x"></div>\';\nel.innerHTML = html;\n',
      'utf8',
    );
    await writeFile(
      path.join(fixture.root, 'src/binary.bin'),
      Buffer.from([0x00, 0xff, 0x80, 0xfe, 0x01, 0x02]),
    );
    await writeFile(path.join(fixture.root, 'vue.js'), 'legacy');
    const result = await checksFor(fixture);
    expect(result.errors.some((error) => error.includes('Forbidden pattern (v-html)'))).toBe(true);
    expect(result.errors.some((error) => error.includes('Forbidden pattern (innerHTML)'))).toBe(
      true,
    );
    expect(result.errors.some((error) => error.includes('src/binary.bin'))).toBe(false);
    expect(result.errors.some((error) => error.includes('Legacy file still exists: vue.js'))).toBe(
      true,
    );
  });
});
