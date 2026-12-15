import { gzipSync } from 'node:zlib';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const basePath = (process.env.VITE_BASE_PATH ?? '/cover-maker/').replace(/\/?$/, '/');
const DEFAULT_SITE_URL = 'https://samithseu.github.io/cover-maker/';
const AUTHOR_URL = 'https://samith.dev/';
const errors: string[] = [];

function normalizeSiteUrl(raw?: string): string {
  const value = (raw ?? DEFAULT_SITE_URL).trim();
  const parsed = new URL(value);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Invalid VITE_SITE_URL protocol: ${value}`);
  }
  parsed.search = '';
  parsed.hash = '';
  return parsed.href.endsWith('/') ? parsed.href : `${parsed.href}/`;
}

const siteUrl = normalizeSiteUrl(process.env.VITE_SITE_URL);
const ogImageUrl = new URL('og-image.png', siteUrl).href;

function fail(message: string): void {
  errors.push(message);
}

function gzipSize(file: Uint8Array): number {
  return gzipSync(file, { level: 9 }).length;
}

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(full)));
    } else {
      files.push(full);
    }
  }
  return files;
}

function resolveDistUrl(url: string): string | null {
  if (!url.startsWith(basePath)) {
    fail(`Asset URL does not start with configured base ${basePath}: ${url}`);
    return null;
  }
  return path.join(distDir, url.slice(basePath.length));
}

interface TagInfo {
  name: string;
  attrs: Record<string, string>;
  raw: string;
}

function parseAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const body = tag.replace(/^<\s*[a-zA-Z0-9-]+/, '').replace(/\/?>$/, '');
  for (const match of body.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    const key = match[1]?.toLowerCase();
    if (key) {
      attrs[key] = match[2] ?? match[3] ?? '';
    }
  }
  return attrs;
}

function collectTags(html: string, name: string): TagInfo[] {
  const tags: TagInfo[] = [];
  const pattern = new RegExp(`<${name}\\b[^>]*>`, 'gi');
  for (const match of html.matchAll(pattern)) {
    tags.push({ name, attrs: parseAttrs(match[0]), raw: match[0] });
  }
  return tags;
}

function metaContent(
  metas: TagInfo[],
  key: 'name' | 'property',
  value: string,
): string | undefined {
  return metas.find((meta) => meta.attrs[key] === value)?.attrs.content;
}

async function parsePng(
  filePath: string,
): Promise<{ width: number; height: number; bytes: number }> {
  const file = await readFile(filePath);
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (file.length < 24 || !signature.every((value, index) => file[index] === value)) {
    throw new Error('not a PNG file');
  }
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  return { width, height, bytes: file.length };
}

if (!existsSync(distDir)) {
  console.error('dist/ does not exist. Run `npm run build` first.');
  process.exit(1);
}

const indexPath = path.join(distDir, 'index.html');
const indexHtml = await readFile(indexPath, 'utf8');
const metas = collectTags(indexHtml, 'meta');
const links = collectTags(indexHtml, 'link');

// 1. Strict production CSP and referrer metadata.
const cspMatch = indexHtml.match(
  /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"\s*\/?>/i,
);
const cspContent = cspMatch?.[1];
if (!cspContent) {
  fail('Missing Content-Security-Policy meta tag in dist/index.html');
} else {
  const directives = new Map<string, string[]>();
  for (const rawDirective of cspContent.split(';')) {
    const parts = rawDirective.trim().split(/\s+/).filter(Boolean);
    const name = parts.shift();
    if (!name) {
      continue;
    }
    directives.set(name, parts);
  }
  const expected = new Map<string, string[]>([
    ['default-src', ["'self'"]],
    ['script-src', ["'self'", "'wasm-unsafe-eval'"]],
    ['style-src', ["'self'"]],
    ['img-src', ["'self'", 'blob:']],
    ['font-src', ["'self'"]],
    ['connect-src', ["'self'"]],
    ['worker-src', ["'self'"]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
  ]);
  for (const [name, expectedTokens] of expected) {
    const actual = directives.get(name);
    if (!actual) {
      fail(`CSP missing directive: ${name}`);
      continue;
    }
    const expectedSorted = [...expectedTokens].sort().join(' ');
    const actualSorted = [...actual].sort().join(' ');
    if (actualSorted !== expectedSorted) {
      fail(`CSP directive ${name} mismatch: expected [${expectedSorted}], got [${actualSorted}]`);
    }
    for (const token of actual) {
      if (token.includes('*') || token.startsWith('http:') || token.startsWith('https:')) {
        fail(`CSP directive ${name} has overly broad token: ${token}`);
      }
      if (token === "'unsafe-eval'" || token === "'unsafe-inline'") {
        fail(`CSP directive ${name} includes forbidden token: ${token}`);
      }
    }
  }
  for (const name of directives.keys()) {
    if (!expected.has(name)) {
      fail(`Unexpected CSP directive: ${name}`);
    }
  }
}

if (
  !/<meta\s+name="referrer"\s+content="strict-origin-when-cross-origin"\s*\/?>/i.test(indexHtml)
) {
  fail('Missing strict referrer meta tag');
}

// 2. No inline scripts, styles, or inline style attributes except one static JSON-LD data block.
if (/<style\b/i.test(indexHtml)) {
  fail('dist/index.html contains an inline <style>');
}
if (/\sstyle\s*=/i.test(indexHtml)) {
  fail('dist/index.html contains an inline style attribute');
}
const scriptOpenCount = (indexHtml.match(/<script\b/gi) ?? []).length;
const scriptTags = [...indexHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
if (scriptTags.length !== scriptOpenCount) {
  fail('dist/index.html contains a malformed or self-closing <script>');
}
let jsonLdCount = 0;
for (const match of scriptTags) {
  const attrs = match[1] ?? '';
  const body = match[2] ?? '';
  if (/\bsrc\s*=/.test(attrs)) {
    continue;
  }
  const typeMatch = attrs.match(/\btype\s*=\s*["']([^"']+)["']/i);
  const type = typeMatch?.[1]?.toLowerCase();
  if (type !== 'application/ld+json') {
    fail('dist/index.html contains an inline executable <script>');
    continue;
  }
  jsonLdCount += 1;
  if (jsonLdCount > 1) {
    fail('dist/index.html contains more than one JSON-LD block');
  }
  if (body.includes('</script')) {
    fail('JSON-LD block contains an unescaped closing script sequence');
  }
  try {
    const data = JSON.parse(body) as Record<string, unknown>;
    if (data['@context'] !== 'https://schema.org' || data['@type'] !== 'WebApplication') {
      fail('JSON-LD must describe a schema.org WebApplication');
    }
    if (data.url !== siteUrl) {
      fail(`JSON-LD url mismatch: expected ${siteUrl}`);
    }
    if (data.image !== ogImageUrl) {
      fail(`JSON-LD image mismatch: expected ${ogImageUrl}`);
    }
    if (data.author === null || typeof data.author !== 'object') {
      fail('JSON-LD missing author');
    } else {
      const author = data.author as Record<string, unknown>;
      if (author.name !== 'Samith Seu' || author.url !== AUTHOR_URL) {
        fail('JSON-LD author must be Samith Seu at https://samith.dev/');
      }
    }
    const offers = data.offers as Record<string, unknown> | undefined;
    if (!offers || offers.price !== '0') {
      fail('JSON-LD offers must declare a free application');
    }
  } catch {
    fail('JSON-LD block is not valid JSON');
  }
}
if (jsonLdCount !== 1) {
  fail(`Expected exactly one JSON-LD block, found ${jsonLdCount}`);
}

// 3. HTML asset references must use the configured base and stay local; metadata/navigation
// links are validated separately and may point only to the canonical site or author URL.
const assetRefs: string[] = [];
for (const link of links) {
  const rels = (link.attrs.rel ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const href = link.attrs.href ?? '';
  if (rels.includes('canonical')) {
    if (href !== siteUrl) {
      fail(`Canonical URL mismatch: expected ${siteUrl}, got ${href}`);
    }
    continue;
  }
  if (rels.includes('author')) {
    if (href !== AUTHOR_URL) {
      fail(`Author link must point to ${AUTHOR_URL}, got ${href}`);
    }
    continue;
  }
  if (!href) {
    fail(`Link tag missing href: ${link.raw}`);
    continue;
  }
  if (/^(https?:)?\/\//i.test(href)) {
    fail(`External HTML link reference: ${href}`);
    continue;
  }
  if (!href.startsWith(basePath)) {
    fail(`HTML link reference does not use base path ${basePath}: ${href}`);
    continue;
  }
  assetRefs.push(href);
}
for (const tag of collectTags(indexHtml, 'script')) {
  const src = tag.attrs.src;
  if (!src) {
    continue;
  }
  if (/^(https?:)?\/\//i.test(src)) {
    fail(`External script reference: ${src}`);
    continue;
  }
  if (!src.startsWith(basePath)) {
    fail(`Script reference does not use base path ${basePath}: ${src}`);
    continue;
  }
  assetRefs.push(src);
}
for (const tag of collectTags(indexHtml, 'img')) {
  const src = tag.attrs.src ?? '';
  if (!src || /^(https?:)?\/\//i.test(src)) {
    fail(`External or missing image reference: ${src}`);
    continue;
  }
  if (!src.startsWith(basePath)) {
    fail(`Image reference does not use base path ${basePath}: ${src}`);
    continue;
  }
  assetRefs.push(src);
}
for (const anchor of collectTags(indexHtml, 'a')) {
  const href = anchor.attrs.href ?? '';
  if (/^(https?:)?\/\//i.test(href)) {
    fail(`Unexpected external anchor URL: ${href}`);
  }
}
if (assetRefs.length === 0) {
  fail('dist/index.html has no local asset references');
}

// 4. SEO, social, author, theme, and fallback metadata contract.
if (!/<html\b[^>]*\blang="km"[^>]*>/i.test(indexHtml)) {
  fail('Missing <html lang="km">');
}
const title = indexHtml.match(/<title>([^<]+)<\/title>/i)?.[1]?.trim() ?? '';
if (title.length < 30 || title.length > 70) {
  fail(`Title length ${title.length} is outside 30-70 characters`);
}
if (!title.includes('កម្មវិធីធ្វើក្របសៀវភៅសរសេរ') || !title.includes('Cover Maker')) {
  fail('Title must include the Khmer tool name and Cover Maker');
}
const description = metaContent(metas, 'name', 'description') ?? '';
if (description.length < 80 || description.length > 160) {
  fail(`Meta description length ${description.length} is outside 80-160 characters`);
}
if (metaContent(metas, 'name', 'author') !== 'Samith Seu') {
  fail('Missing or incorrect author meta tag');
}
if (metaContent(metas, 'name', 'robots') !== 'index,follow,max-image-preview:large') {
  fail('Missing robots meta tag');
}
if (metaContent(metas, 'name', 'application-name') !== 'Cover Maker') {
  fail('Missing application-name meta tag');
}
if (metaContent(metas, 'name', 'color-scheme') !== 'light dark') {
  fail('Missing color-scheme meta tag');
}
const themeColors = metas.filter((meta) => meta.attrs.name === 'theme-color');
const themeMedia = themeColors.map((meta) => meta.attrs.media ?? '').sort();
if (
  themeColors.length !== 2 ||
  themeMedia[0] !== '(prefers-color-scheme: dark)' ||
  themeMedia[1] !== '(prefers-color-scheme: light)' ||
  !themeColors.every((meta) => /^#[0-9a-f]{6}$/i.test(meta.attrs.content ?? ''))
) {
  fail('Expected two light/dark theme-color meta tags with hex colors');
}
if (metaContent(metas, 'property', 'og:type') !== 'website') {
  fail('Missing og:type meta tag');
}
if (metaContent(metas, 'property', 'og:site_name') !== 'Cover Maker') {
  fail('Missing og:site_name meta tag');
}
if (metaContent(metas, 'property', 'og:title') !== title) {
  fail('og:title must match the document title');
}
if (metaContent(metas, 'property', 'og:description') !== description) {
  fail('og:description must match the meta description');
}
if (metaContent(metas, 'property', 'og:locale') !== 'km_KH') {
  fail('Missing og:locale meta tag');
}
if (metaContent(metas, 'property', 'og:url') !== siteUrl) {
  fail(`og:url mismatch: expected ${siteUrl}`);
}
if (metaContent(metas, 'property', 'og:image') !== ogImageUrl) {
  fail(`og:image mismatch: expected ${ogImageUrl}`);
}
if (metaContent(metas, 'property', 'og:image:secure_url') !== ogImageUrl) {
  fail(`og:image:secure_url mismatch: expected ${ogImageUrl}`);
}
if (metaContent(metas, 'property', 'og:image:type') !== 'image/png') {
  fail('Missing og:image:type image/png');
}
if (metaContent(metas, 'property', 'og:image:width') !== '1200') {
  fail('Missing og:image:width 1200');
}
if (metaContent(metas, 'property', 'og:image:height') !== '630') {
  fail('Missing og:image:height 630');
}
if (!metaContent(metas, 'property', 'og:image:alt')) {
  fail('Missing og:image:alt');
}
if (metaContent(metas, 'name', 'twitter:card') !== 'summary_large_image') {
  fail('Missing twitter:card summary_large_image');
}
if (metaContent(metas, 'name', 'twitter:title') !== title) {
  fail('twitter:title must match the document title');
}
if (metaContent(metas, 'name', 'twitter:description') !== description) {
  fail('twitter:description must match the meta description');
}
if (metaContent(metas, 'name', 'twitter:image') !== ogImageUrl) {
  fail(`twitter:image mismatch: expected ${ogImageUrl}`);
}
if (!metaContent(metas, 'name', 'twitter:image:alt')) {
  fail('Missing twitter:image:alt');
}
const canonicalLinks = links.filter((link) =>
  (link.attrs.rel ?? '').toLowerCase().split(/\s+/).includes('canonical'),
);
if (canonicalLinks.length !== 1) {
  fail(`Expected exactly one canonical link, found ${canonicalLinks.length}`);
}
const authorLinks = links.filter((link) =>
  (link.attrs.rel ?? '').toLowerCase().split(/\s+/).includes('author'),
);
if (authorLinks.length !== 1 || authorLinks[0]?.attrs.href !== AUTHOR_URL) {
  fail(`Expected link rel="author" href="${AUTHOR_URL}"`);
}
const noscript = indexHtml.match(/<noscript>([\s\S]*?)<\/noscript>/i)?.[1] ?? '';
if (!noscript.includes('កម្មវិធីធ្វើក្របសៀវភៅសរសេរ')) {
  fail('Missing crawlable <noscript> fallback heading');
}
if (/samith\.dev|Samith Seu/i.test(noscript)) {
  fail('Author name/link must stay in metadata only, not in the <noscript> UI fallback');
}

// 5. Brand PNG assets and manifest.
async function checkPng(
  filePath: string,
  width: number,
  height: number,
  maxBytes?: number,
): Promise<void> {
  if (!existsSync(filePath)) {
    fail(`Missing PNG asset: ${path.relative(distDir, filePath)}`);
    return;
  }
  try {
    const png = await parsePng(filePath);
    if (png.width !== width || png.height !== height) {
      fail(
        `PNG ${path.relative(distDir, filePath)} is ${png.width}x${png.height}, expected ${width}x${height}`,
      );
    }
    if (maxBytes !== undefined && png.bytes > maxBytes) {
      fail(`PNG ${path.relative(distDir, filePath)} is ${png.bytes} bytes, exceeds ${maxBytes}`);
    }
  } catch (error) {
    fail(`Invalid PNG ${path.relative(distDir, filePath)}: ${(error as Error).message}`);
  }
}

await checkPng(path.join(distDir, 'og-image.png'), 1200, 630, 300 * 1024);
await checkPng(path.join(distDir, 'favicon-32.png'), 32, 32);
await checkPng(path.join(distDir, 'apple-touch-icon.png'), 180, 180);
await checkPng(path.join(distDir, 'icons/icon-192.png'), 192, 192);
await checkPng(path.join(distDir, 'icons/icon-512.png'), 512, 512);
await checkPng(path.join(distDir, 'icons/icon-maskable-512.png'), 512, 512);

const manifestPath = path.join(distDir, 'manifest.webmanifest');
if (!existsSync(manifestPath)) {
  fail('Missing dist/manifest.webmanifest');
} else {
  try {
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>;
    if (manifest.name !== 'Cover Maker' || manifest.short_name !== 'Cover Maker') {
      fail('Manifest name/short_name must be Cover Maker');
    }
    if (manifest.lang !== 'km' || manifest.start_url !== './' || manifest.scope !== './') {
      fail('Manifest lang/start_url/scope mismatch');
    }
    if (manifest.display !== 'standalone') {
      fail('Manifest display must be standalone');
    }
    const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
    if (icons.length < 3) {
      fail('Manifest must declare at least 3 icons');
    }
    for (const rawIcon of icons) {
      if (!rawIcon || typeof rawIcon !== 'object') {
        fail('Manifest icon entry is invalid');
        continue;
      }
      const icon = rawIcon as Record<string, unknown>;
      const src = typeof icon.src === 'string' ? icon.src : '';
      if (!src || /^(https?:)?\/\//i.test(src) || path.isAbsolute(src)) {
        fail(`Manifest icon src must be relative/local: ${src}`);
        continue;
      }
      const iconPath = path.join(distDir, src);
      if (!existsSync(iconPath)) {
        fail(`Manifest icon missing from dist: ${src}`);
        continue;
      }
      const sizesLabel = typeof icon.sizes === 'string' ? icon.sizes : '';
      const size = sizesLabel.split('x');
      const width = Number(size[0]);
      const height = Number(size[1]);
      try {
        const png = await parsePng(iconPath);
        if (png.width !== width || png.height !== height) {
          fail(`Manifest icon ${src} dimensions do not match ${sizesLabel}`);
        }
      } catch (error) {
        fail(`Manifest icon ${src} is not a valid PNG: ${(error as Error).message}`);
      }
    }
  } catch {
    fail('dist/manifest.webmanifest is not valid JSON');
  }
}

// 6. robots.txt and sitemap.xml.
const robotsPath = path.join(distDir, 'robots.txt');
if (!existsSync(robotsPath)) {
  fail('Missing dist/robots.txt');
} else {
  const robots = await readFile(robotsPath, 'utf8');
  if (!robots.includes('User-agent: *') || !robots.includes(`Sitemap: ${siteUrl}sitemap.xml`)) {
    fail('robots.txt must allow crawling and reference the sitemap');
  }
}
const sitemapPath = path.join(distDir, 'sitemap.xml');
if (!existsSync(sitemapPath)) {
  fail('Missing dist/sitemap.xml');
} else {
  const sitemap = await readFile(sitemapPath, 'utf8');
  if (!sitemap.includes(`<loc>${siteUrl.replaceAll('&', '&amp;')}</loc>`)) {
    fail('sitemap.xml must contain the canonical URL');
  }
}

// 6b. Build-generated service worker contract and size budget.
const serviceWorkerPath = path.join(distDir, 'sw.js');
let serviceWorkerGzipBytes = 0;
if (!existsSync(serviceWorkerPath)) {
  fail('Missing dist/sw.js');
} else {
  const serviceWorker = await readFile(serviceWorkerPath, 'utf8');
  if (serviceWorker.trim().length === 0) {
    fail('dist/sw.js is empty');
  }
  serviceWorkerGzipBytes = gzipSize(Buffer.from(serviceWorker, 'utf8'));
  const serviceWorkerBudget = 8 * 1024;
  if (serviceWorkerGzipBytes > serviceWorkerBudget) {
    fail(
      `Service worker gzip size ${serviceWorkerGzipBytes} bytes exceeds budget ${serviceWorkerBudget} bytes`,
    );
  }
  if (/\bimportScripts\s*\(/.test(serviceWorker) || /(?:^|\n)\s*import\s/.test(serviceWorker)) {
    fail('dist/sw.js must be a standalone classic script without imports');
  }
  if (/\beval\s*\(|\bnew\s+Function\s*\(/.test(serviceWorker)) {
    fail('dist/sw.js contains forbidden eval/Function usage');
  }
  if (/<script\b|<html\b/i.test(serviceWorker)) {
    fail('dist/sw.js contains inline HTML/script markup');
  }
  if (/https?:\/\//i.test(serviceWorker)) {
    fail('dist/sw.js contains an external URL');
  }
  if (/\.(?:wasm|ttf)\b/i.test(serviceWorker)) {
    fail('dist/sw.js must not precache or intercept heavy WASM/font assets');
  }
  if (!/cover-maker-shell-[a-z0-9]{6,}/.test(serviceWorker)) {
    fail('dist/sw.js is missing the build-scoped cover-maker-shell cache marker');
  }
  for (const required of ['skipWaiting', 'clients.claim', 'no-store', 'no-cache']) {
    if (!serviceWorker.includes(required)) {
      fail(`dist/sw.js is missing required strategy marker: ${required}`);
    }
  }
}

// 7. Initial JS + CSS gzip budget and lazy chunk budgets.
const entryScripts = [
  ...indexHtml.matchAll(/<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"[^>]*>/g),
].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));
const entryStyles = [
  ...indexHtml.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/g),
].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));
if (entryScripts.length === 0) {
  fail('No entry module script found in dist/index.html');
}
if (entryStyles.length === 0) {
  fail('No stylesheet found in dist/index.html');
}
let initialGzipBytes = 0;
for (const ref of [...entryScripts, ...entryStyles]) {
  const resolved = resolveDistUrl(ref);
  if (!resolved || !existsSync(resolved)) {
    fail(`Referenced entry asset missing: ${ref}`);
    continue;
  }
  initialGzipBytes += gzipSize(await readFile(resolved));
}
const budgetBytes = 42 * 1024;
if (initialGzipBytes > budgetBytes) {
  fail(`Initial JS+CSS gzip size ${initialGzipBytes} bytes exceeds budget ${budgetBytes} bytes`);
}

const assetDir = path.join(distDir, 'assets');
const assetFiles = await walk(assetDir);
const compilerWorker = assetFiles.find((file) =>
  /^compiler\.worker-.*\.js$/.test(path.basename(file)),
);
if (!compilerWorker) {
  fail('Compiler worker JS artifact not found in dist/assets');
} else {
  const workerGzip = gzipSize(await readFile(compilerWorker));
  const workerBudget = 36 * 1024;
  if (workerGzip > workerBudget) {
    fail(`Compiler worker gzip size ${workerGzip} bytes exceeds budget ${workerBudget} bytes`);
  }
}
const rendererChunk = assetFiles.find((file) => /^renderer-.*\.js$/.test(path.basename(file)));
if (!rendererChunk) {
  fail('Renderer lazy chunk JS artifact not found in dist/assets');
} else {
  const rendererGzip = gzipSize(await readFile(rendererChunk));
  const rendererBudget = 8 * 1024;
  if (rendererGzip > rendererBudget) {
    fail(`Renderer chunk gzip size ${rendererGzip} bytes exceeds budget ${rendererBudget} bytes`);
  }
}

// 8. WASM must be emitted as separate assets, never inlined.
const wasmFiles = assetFiles.filter((file) => file.endsWith('.wasm'));
if (!wasmFiles.some((file) => path.basename(file).includes('typst_ts_web_compiler_bg'))) {
  fail('Compiler WASM artifact not found in dist/assets');
}
if (!wasmFiles.some((file) => path.basename(file).includes('typst_ts_renderer_bg'))) {
  fail('Renderer WASM artifact not found in dist/assets');
}
const compilerWasm = wasmFiles.find((file) =>
  path.basename(file).includes('typst_ts_web_compiler_bg'),
);
if (compilerWasm && (await stat(compilerWasm)).size < 1_000_000) {
  fail('Compiler WASM artifact is unexpectedly small');
}

const distFiles = await walk(distDir);
const textFiles = distFiles.filter((file) => /\.(html|css|js|mjs)$/.test(file));
const allowedExternalPrefixes = [
  'http://www.w3.org/',
  'https://vuejs.org/',
  'https://cdn.jsdelivr.net/gh/typst/typst-assets@',
  'https://cdn.jsdelivr.net/gh/typst/typst-dev-assets@',
  'https://packages.typst.org/',
];
for (const file of textFiles) {
  const text = await readFile(file, 'utf8');
  if (/data:application\/wasm/i.test(text) || /\.wasm[^"'`\s]*["'`];base64/i.test(text)) {
    fail(`Inlined WASM data URL found in ${path.relative(root, file)}`);
  }
  if (file.endsWith('.js') || file.endsWith('.mjs')) {
    if (/\bwindow\.print\s*\(/.test(text)) {
      fail(`window.print found in ${path.relative(root, file)}`);
    }
    if (/cdn-icons-png\.flaticon\.com|fonts\/inter-varfont/i.test(text)) {
      fail(`Legacy external asset reference found in ${path.relative(root, file)}`);
    }
    if (/(^|[^a-z-])'unsafe-eval'|"unsafe-eval"|\(\s*'unsafe-eval'|"unsafe-inline"/.test(text)) {
      fail(`Forbidden CSP token found in ${path.relative(root, file)}`);
    }
    for (const match of text.matchAll(/https?:\/\/[^\s"'`)<]+/g)) {
      const url = match[0];
      if (!allowedExternalPrefixes.some((prefix) => url.startsWith(prefix))) {
        fail(`Unexpected external URL string "${url}" in ${path.relative(root, file)}`);
      }
    }
  }
  if (file.endsWith('.css')) {
    if (/url\(\s*["']?https?:\/\//i.test(text)) {
      fail(`External CSS url() found in ${path.relative(root, file)}`);
    }
  }
}

// 9. Forbidden patterns in authored source and HTML/CSS (runtime library code may
// contain inert internals, covered by E2E network/DOM assertions instead).
const sourceFiles = [...(await walk(path.join(root, 'src'))), path.join(root, 'index.html')];
const forbiddenSourcePatterns: Array<[string, RegExp]> = [
  ['v-html', /\bv-html\b/],
  ['innerHTML', /\binnerHTML\b/],
  ['outerHTML', /\bouterHTML\b/],
  ['insertAdjacentHTML', /\binsertAdjacentHTML\b/],
  ['document.write', /\bdocument\.write\s*\(/],
  ['window.print', /\bwindow\.print\s*\(/],
  ['Flaticon CDN', /cdn-icons-png\.flaticon\.com/],
  ['external jsdelivr', /cdn\.jsdelivr\.net/],
  ['legacy vendored Vue', /vendor.*vue\.js/i],
];
for (const file of sourceFiles) {
  const text = await readFile(file, 'utf8');
  for (const [label, pattern] of forbiddenSourcePatterns) {
    if (pattern.test(text)) {
      fail(`Forbidden pattern (${label}) found in ${path.relative(root, file)}`);
    }
  }
}
for (const legacy of ['vue.js', 'script.js', 'style.css', 'fonts/inter-varfont.ttf']) {
  if (existsSync(path.join(root, legacy))) {
    fail(`Legacy file still exists: ${legacy}`);
  }
}

// 10. GitHub Pages marker.
if (!existsSync(path.join(distDir, '.nojekyll'))) {
  fail('dist/.nojekyll is missing');
}

if (errors.length > 0) {
  console.error(`dist checks failed (${errors.length}):`);
  for (const error of errors) {
    console.error(` - ${error}`);
  }
  process.exit(1);
}

console.log(
  `dist checks passed: initial JS+CSS ${(initialGzipBytes / 1024).toFixed(2)} KB gzip ` +
    `(budget ${(budgetBytes / 1024).toFixed(0)} KB), ` +
    `service worker ${(serviceWorkerGzipBytes / 1024).toFixed(2)} KB gzip (budget 8 KB), ` +
    `${wasmFiles.length} separate WASM assets, strict CSP, metadata/SEO, no external HTML/CSS assets.`,
);
