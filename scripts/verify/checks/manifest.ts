import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  MANIFEST_DISPLAY,
  MANIFEST_FILENAME,
  MANIFEST_ICON_SPECS,
  MANIFEST_LANG,
  MANIFEST_NAME,
  MANIFEST_SCOPE,
  MANIFEST_START_URL,
} from '../../config/assets';
import { resolveContainedPath } from '../../lib/files';
import { parsePng } from '../../lib/png';
import type { DistCheckContext } from './context';

const ALLOWED_ICON_PURPOSES = new Set(['any', 'maskable', 'monochrome']);

export async function runManifestChecks(context: DistCheckContext): Promise<void> {
  const manifestPath = path.join(context.distDir, MANIFEST_FILENAME);
  if (!existsSync(manifestPath)) {
    context.fail(`Missing dist/${MANIFEST_FILENAME}`);
    return;
  }
  let manifest: Record<string, unknown>;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>;
  } catch {
    context.fail(`dist/${MANIFEST_FILENAME} is not valid JSON`);
    return;
  }
  if (manifest.name !== MANIFEST_NAME || manifest.short_name !== MANIFEST_NAME) {
    context.fail(`Manifest name/short_name must be ${MANIFEST_NAME}`);
  }
  if (
    manifest.lang !== MANIFEST_LANG ||
    manifest.start_url !== MANIFEST_START_URL ||
    manifest.scope !== MANIFEST_SCOPE
  ) {
    context.fail('Manifest lang/start_url/scope mismatch');
  }
  if (manifest.display !== MANIFEST_DISPLAY) {
    context.fail(`Manifest display must be ${MANIFEST_DISPLAY}`);
  }
  const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
  if (icons.length < MANIFEST_ICON_SPECS.length) {
    context.fail(`Manifest must declare at least ${MANIFEST_ICON_SPECS.length} icons`);
  }
  const seenSources = new Set<string>();
  for (const rawIcon of icons) {
    if (!rawIcon || typeof rawIcon !== 'object') {
      context.fail('Manifest icon entry is invalid');
      continue;
    }
    const icon = rawIcon as Record<string, unknown>;
    const src = typeof icon.src === 'string' ? icon.src : '';
    if (!src || /^(?:https?:)?\/\//i.test(src) || path.isAbsolute(src) || src.includes('\\')) {
      context.fail(`Manifest icon src must be relative/local: ${src}`);
      continue;
    }
    if (seenSources.has(src)) {
      context.fail(`Duplicate manifest icon src: ${src}`);
    }
    seenSources.add(src);
    const iconPath = resolveContainedPath(context.distDir, src);
    if (!iconPath) {
      context.fail(`Manifest icon escapes dist directory: ${src}`);
      continue;
    }
    if (!existsSync(iconPath)) {
      context.fail(`Manifest icon missing from dist: ${src}`);
      continue;
    }
    if (icon.type !== 'image/png') {
      context.fail(`Manifest icon ${src} must have type image/png`);
    }
    const sizesLabel = typeof icon.sizes === 'string' ? icon.sizes : '';
    const sizeMatch = /^(\d+)x(\d+)$/.exec(sizesLabel);
    if (!sizeMatch) {
      context.fail(`Manifest icon ${src} has invalid sizes: ${sizesLabel}`);
      continue;
    }
    const width = Number(sizeMatch[1]);
    const height = Number(sizeMatch[2]);
    try {
      const png = parsePng(await readFile(iconPath));
      if (png.width !== width || png.height !== height) {
        context.fail(`Manifest icon ${src} dimensions do not match ${sizesLabel}`);
      }
    } catch (error) {
      context.fail(
        `Manifest icon ${src} is not a valid PNG: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const purpose = icon.purpose;
    if (typeof purpose !== 'string' || purpose.trim().length === 0) {
      context.fail(`Manifest icon ${src} is missing purpose`);
    } else {
      const purposes = purpose.split(/\s+/);
      if (purposes.some((entry) => !ALLOWED_ICON_PURPOSES.has(entry))) {
        context.fail(`Manifest icon ${src} has invalid purpose: ${purpose}`);
      }
    }
    const spec = MANIFEST_ICON_SPECS.find((entry) => entry.src === src);
    if (!spec) {
      context.fail(`Unexpected manifest icon: ${src}`);
    } else if (
      sizesLabel !== spec.sizes ||
      icon.type !== spec.type ||
      icon.purpose !== spec.purpose
    ) {
      context.fail(`Manifest icon contract mismatch for ${src}`);
    }
  }
  for (const spec of MANIFEST_ICON_SPECS) {
    if (!seenSources.has(spec.src)) {
      context.fail(`Missing required manifest icon: ${spec.src}`);
    }
  }
}
