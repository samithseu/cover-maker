import { gzipSync } from 'node:zlib';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const basePath = (process.env.VITE_BASE_PATH ?? '/cover-maker/').replace(/\/?$/, '/');
const errors: string[] = [];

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

if (!existsSync(distDir)) {
  console.error('dist/ does not exist. Run `npm run build` first.');
  process.exit(1);
}

const indexPath = path.join(distDir, 'index.html');
const indexHtml = await readFile(indexPath, 'utf8');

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

// 2. No inline scripts/styles and no inline style attributes in HTML.
if (/<script\b(?![^>]*\bsrc=)[^>]*>/i.test(indexHtml)) {
  fail('dist/index.html contains an inline <script>');
}
if (/<style\b/i.test(indexHtml)) {
  fail('dist/index.html contains an inline <style>');
}
if (/\sstyle="/i.test(indexHtml)) {
  fail('dist/index.html contains an inline style attribute');
}

// 3. HTML asset references must use the configured base and stay local.
const htmlRefs = [...indexHtml.matchAll(/(?:src|href)="([^"]+)"/g)].flatMap((match) =>
  match[1] === undefined ? [] : [match[1]],
);
if (htmlRefs.length === 0) {
  fail('dist/index.html has no asset references');
}
for (const ref of htmlRefs) {
  if (/^(https?:)?\/\//i.test(ref)) {
    fail(`External HTML reference: ${ref}`);
    continue;
  }
  if (!ref.startsWith(basePath)) {
    fail(`HTML reference does not use base path ${basePath}: ${ref}`);
  }
}

// 4. Initial JS + CSS gzip budget (entry script and stylesheet only).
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
const budgetBytes = 70 * 1024;
if (initialGzipBytes > budgetBytes) {
  fail(`Initial JS+CSS gzip size ${initialGzipBytes} bytes exceeds budget ${budgetBytes} bytes`);
}

// 5. WASM must be emitted as separate assets, never inlined.
const assetDir = path.join(distDir, 'assets');
const assetFiles = await walk(assetDir);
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

// 6. Forbidden patterns in authored source and HTML/CSS (runtime library code may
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

// 7. GitHub Pages marker.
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
    `${wasmFiles.length} separate WASM assets, strict CSP, no external HTML/CSS assets.`,
);
