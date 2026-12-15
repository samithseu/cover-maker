import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { AUTHOR_URL } from '../../config/site';
import { DIST_PNG_SPECS } from '../../config/assets';
import { collectTags } from '../../lib/html';
import { listFiles } from '../../lib/files';
import { parsePng } from '../../lib/png';
import { resolveDistUrl, type DistCheckContext } from './context';

function isExternalUrl(value: string): boolean {
  return /^(?:https?:)?\/\//i.test(value.trim());
}

function parseSrcset(value: string): string[] {
  return value
    .split(',')
    .map((candidate) => candidate.trim().split(/\s+/)[0] ?? '')
    .filter((url) => url.length > 0);
}

export async function checkPngAsset(
  context: DistCheckContext,
  distPath: string,
  width: number,
  height: number,
  maxBytes?: number,
): Promise<void> {
  const filePath = path.join(context.distDir, distPath);
  if (!existsSync(filePath)) {
    context.fail(`Missing PNG asset: ${distPath}`);
    return;
  }
  try {
    const bytes = await readFile(filePath);
    const png = parsePng(bytes);
    if (png.width !== width || png.height !== height) {
      context.fail(`PNG ${distPath} is ${png.width}x${png.height}, expected ${width}x${height}`);
    }
    if (maxBytes !== undefined && png.bytes > maxBytes) {
      context.fail(`PNG ${distPath} is ${png.bytes} bytes, exceeds ${maxBytes}`);
    }
  } catch (error) {
    context.fail(
      `Invalid PNG ${distPath}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export async function runAssetChecks(context: DistCheckContext): Promise<void> {
  const html = context.indexHtml;
  if (html !== null) {
    const links = collectTags(html, 'link');
    const assetRefs: string[] = [];
    for (const link of links) {
      const rels = (link.attrs.rel ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const href = link.attrs.href ?? '';
      if (rels.includes('canonical')) {
        if (href !== context.siteUrl) {
          context.fail(`Canonical URL mismatch: expected ${context.siteUrl}, got ${href}`);
        }
        continue;
      }
      if (rels.includes('author')) {
        if (href !== AUTHOR_URL) {
          context.fail(`Author link must point to ${AUTHOR_URL}, got ${href}`);
        }
        continue;
      }
      if (!href) {
        context.fail(`Link tag missing href: ${link.raw}`);
        continue;
      }
      if (isExternalUrl(href)) {
        context.fail(`External HTML link reference: ${href}`);
        continue;
      }
      if (!href.startsWith(context.basePath)) {
        context.fail(`HTML link reference does not use base path ${context.basePath}: ${href}`);
        continue;
      }
      assetRefs.push(href);
    }
    for (const tag of collectTags(html, 'script')) {
      const src = tag.attrs.src;
      if (!src) {
        continue;
      }
      if (isExternalUrl(src)) {
        context.fail(`External script reference: ${src}`);
        continue;
      }
      if (!src.startsWith(context.basePath)) {
        context.fail(`Script reference does not use base path ${context.basePath}: ${src}`);
        continue;
      }
      assetRefs.push(src);
    }
    for (const tagName of ['img', 'source'] as const) {
      for (const tag of collectTags(html, tagName)) {
        const src = tag.attrs.src;
        if (tagName === 'img' || src !== undefined) {
          if (!src || isExternalUrl(src)) {
            context.fail(`External or missing image reference: ${src ?? ''}`);
          } else if (!src.startsWith(context.basePath)) {
            context.fail(`Image reference does not use base path ${context.basePath}: ${src}`);
          } else {
            assetRefs.push(src);
          }
        }
        const srcset = tag.attrs.srcset;
        if (srcset !== undefined) {
          const candidates = parseSrcset(srcset);
          if (candidates.length === 0) {
            context.fail(`Empty srcset attribute in <${tagName}>`);
          }
          for (const candidate of candidates) {
            if (/^data:/i.test(candidate) || isExternalUrl(candidate)) {
              context.fail(`External or inline srcset candidate: ${candidate}`);
            } else if (!candidate.startsWith(context.basePath)) {
              context.fail(
                `srcset candidate does not use base path ${context.basePath}: ${candidate}`,
              );
            } else {
              assetRefs.push(candidate);
            }
          }
        }
      }
    }
    for (const anchor of collectTags(html, 'a')) {
      const href = anchor.attrs.href ?? '';
      if (isExternalUrl(href)) {
        context.fail(`Unexpected external anchor URL: ${href}`);
      }
    }
    if (assetRefs.length === 0) {
      context.fail('dist/index.html has no local asset references');
    }
    for (const ref of assetRefs) {
      const resolved = resolveDistUrl(context, ref);
      if (!resolved) {
        continue;
      }
      try {
        if (!(await stat(resolved)).isFile()) {
          context.fail(`Referenced HTML asset is not a file: ${ref}`);
        }
      } catch {
        context.fail(`Referenced HTML asset is missing: ${ref}`);
      }
    }
  }

  for (const spec of DIST_PNG_SPECS) {
    await checkPngAsset(context, spec.distPath, spec.width, spec.height, spec.maxBytes);
  }

  const assetDir = path.join(context.distDir, 'assets');
  let assetFiles: string[] = [];
  try {
    assetFiles = (await listFiles(assetDir)).map((file) => path.join(assetDir, file));
  } catch {
    context.fail('dist/assets directory is missing');
  }
  const wasmFiles = assetFiles.filter((file) => file.endsWith('.wasm'));
  context.stats.wasmAssets = wasmFiles.length;
  if (!wasmFiles.some((file) => path.basename(file).includes('typst_ts_web_compiler_bg'))) {
    context.fail('Compiler WASM artifact not found in dist/assets');
  }
  if (!wasmFiles.some((file) => path.basename(file).includes('typst_ts_renderer_bg'))) {
    context.fail('Renderer WASM artifact not found in dist/assets');
  }
  const compilerWasm = wasmFiles.find((file) =>
    path.basename(file).includes('typst_ts_web_compiler_bg'),
  );
  if (compilerWasm && (await stat(compilerWasm)).size < 1_000_000) {
    context.fail('Compiler WASM artifact is unexpectedly small');
  }

  if (!existsSync(path.join(context.distDir, '.nojekyll'))) {
    context.fail('dist/.nojekyll is missing');
  }
}
