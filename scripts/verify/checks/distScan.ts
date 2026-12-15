import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { walk } from '../../lib/files';
import type { DistCheckContext } from './context';

const TEXT_FILE_PATTERN = /\.(?:html|css|js|mjs|svg|json|webmanifest)$/i;
const ALLOWED_EXTERNAL_PREFIXES = [
  'http://www.w3.org/',
  'https://vuejs.org/',
  'https://cdn.jsdelivr.net/gh/typst/typst-assets@',
  'https://cdn.jsdelivr.net/gh/typst/typst-dev-assets@',
  'https://packages.typst.org/',
];
const FORBIDDEN_CSP_TOKEN = /['"]unsafe-(?:eval|inline)['"]/i;
const EVAL_OR_FUNCTION = /\beval\s*\(|\bnew\s+Function\s*\(/;
const LEGACY_EXTERNAL = /cdn-icons-png\.flaticon\.com|fonts\/inter-varfont/i;
const SECRET_BASENAME_PATTERNS = [
  /^\.env(?:\.|$)/i,
  /^\.npmrc$/i,
  /^\.git(?:ignore)?$/i,
  /\.(?:pem|key)$/i,
  /^id_rsa(?:\.|$)/i,
  /^credentials(?:\.|$)/i,
  /^secret(?:s)?(?:\.|$)/i,
];
const LEGACY_DIST_FILES = new Set(['vue.js', 'script.js', 'style.css', 'fonts/inter-varfont.ttf']);

function hasAllowedExternal(url: string): boolean {
  return ALLOWED_EXTERNAL_PREFIXES.some((prefix) => url.startsWith(prefix));
}

export async function runDistScan(context: DistCheckContext): Promise<void> {
  let files: string[];
  try {
    files = await walk(context.distDir);
  } catch {
    return;
  }
  for (const file of files) {
    const relative = path.relative(context.distDir, file).split(path.sep).join('/');
    const basename = path.basename(file);
    if (file.endsWith('.map')) {
      context.fail(`Source map file found in dist: ${relative}`);
    }
    if (LEGACY_DIST_FILES.has(relative)) {
      context.fail(`Legacy file found in dist: ${relative}`);
    }
    if (relative !== '.nojekyll') {
      const segments = relative.split('/');
      if (segments.some((segment) => segment.startsWith('.') && segment !== '.well-known')) {
        context.fail(`Stray hidden file found in dist: ${relative}`);
      }
    }
    if (SECRET_BASENAME_PATTERNS.some((pattern) => pattern.test(basename))) {
      context.fail(`Potential secret file found in dist: ${relative}`);
    }
    if (!TEXT_FILE_PATTERN.test(file)) {
      continue;
    }
    const fileStat = await stat(file);
    if (!fileStat.isFile()) {
      continue;
    }
    const text = await readFile(file, 'utf8');
    if (/data:application\/wasm/i.test(text) || /\.wasm[^"'`\s]*["'`];base64/i.test(text)) {
      context.fail(`Inlined WASM data URL found in dist/${relative}`);
    }
    if (LEGACY_EXTERNAL.test(text)) {
      context.fail(`Legacy external asset reference found in dist/${relative}`);
    }
    if (file.endsWith('.js') || file.endsWith('.mjs')) {
      if (/\bwindow\.print\s*\(/.test(text)) {
        context.fail(`window.print found in dist/${relative}`);
      }
      if (FORBIDDEN_CSP_TOKEN.test(text)) {
        context.fail(`Forbidden CSP token found in dist/${relative}`);
      }
      if (EVAL_OR_FUNCTION.test(text)) {
        context.fail(`Forbidden eval/Function usage found in dist/${relative}`);
      }
      for (const match of text.matchAll(/https?:\/\/[^\s"'`)<]+/g)) {
        const url = match[0];
        if (!hasAllowedExternal(url)) {
          context.fail(`Unexpected external URL string "${url}" in dist/${relative}`);
        }
      }
    } else if (file.endsWith('.css')) {
      if (/url\(\s*["']?(?:(?:https?:)?\/\/)/i.test(text)) {
        context.fail(`External CSS url() found in dist/${relative}`);
      }
      if (/@import\b/i.test(text)) {
        context.fail(`CSS @import found in dist/${relative}`);
      }
    } else if (file.endsWith('.svg') || file.endsWith('.json') || file.endsWith('.webmanifest')) {
      for (const match of text.matchAll(/https?:\/\/[^\s"'`)<]+/g)) {
        const url = match[0];
        if (!hasAllowedExternal(url)) {
          context.fail(`Unexpected external URL string "${url}" in dist/${relative}`);
        }
      }
    }
  }
}
