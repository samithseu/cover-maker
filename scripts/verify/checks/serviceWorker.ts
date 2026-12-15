import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Script } from 'node:vm';
import { collectServiceWorkerAssets, renderServiceWorker } from '../../build/serviceWorker';
import { BUDGETS } from '../../config/budgets';
import { gzipSize } from '../../lib/gzip';
import type { DistCheckContext } from './context';

export async function runServiceWorkerChecks(context: DistCheckContext): Promise<void> {
  const serviceWorkerPath = path.join(context.distDir, 'sw.js');
  if (!existsSync(serviceWorkerPath)) {
    context.fail('Missing dist/sw.js');
    return;
  }
  const bytes = await readFile(serviceWorkerPath);
  const serviceWorker = bytes.toString('utf8');
  if (serviceWorker.trim().length === 0) {
    context.fail('dist/sw.js is empty');
  }
  const gzipBytes = gzipSize(bytes);
  const budgetBytes = BUDGETS.serviceWorker.bytes;
  context.stats.serviceWorker = {
    rawBytes: bytes.byteLength,
    gzipBytes,
    measuredBytes: gzipBytes,
    budgetBytes,
    headroomBytes: budgetBytes - gzipBytes,
  };
  if (gzipBytes > budgetBytes) {
    context.fail(`Service worker gzip size ${gzipBytes} bytes exceeds budget ${budgetBytes} bytes`);
  }
  if (/\bimportScripts\s*\(/.test(serviceWorker) || /(?:^|\n)\s*import\s/.test(serviceWorker)) {
    context.fail('dist/sw.js must be a standalone classic script without imports');
  }
  if (/\beval\s*\(|\bnew\s+Function\s*\(/.test(serviceWorker)) {
    context.fail('dist/sw.js contains forbidden eval/Function usage');
  }
  if (/<script\b|<html\b/i.test(serviceWorker)) {
    context.fail('dist/sw.js contains inline HTML/script markup');
  }
  if (/https?:\/\//i.test(serviceWorker)) {
    context.fail('dist/sw.js contains an external URL');
  }
  if (/\.(?:wasm|ttf)\b/i.test(serviceWorker)) {
    context.fail('dist/sw.js must not precache or intercept heavy WASM/font assets');
  }
  if (!/cover-maker-shell-[a-z0-9]{6,}/.test(serviceWorker)) {
    context.fail('dist/sw.js is missing the build-scoped cover-maker-shell cache marker');
  }
  for (const required of ['skipWaiting', 'clients.claim', 'no-store', 'no-cache']) {
    if (!serviceWorker.includes(required)) {
      context.fail(`dist/sw.js is missing required strategy marker: ${required}`);
    }
  }

  try {
    const expectedAssets = await collectServiceWorkerAssets(context.distDir, context.basePath);
    const expectedSource = renderServiceWorker({
      buildId: expectedAssets.buildId,
      basePath: context.basePath,
      immutableAssets: expectedAssets.immutableAssets,
      publicAssets: expectedAssets.publicAssets,
    });
    if (serviceWorker !== expectedSource) {
      context.fail(
        'dist/sw.js does not match renderServiceWorker(collectServiceWorkerAssets(dist))',
      );
    }
  } catch (error) {
    context.fail(
      `Unable to verify service worker allowlist/render: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  try {
    new Script(serviceWorker, { filename: 'dist/sw.js' });
  } catch (error) {
    context.fail(
      `dist/sw.js failed to parse as a classic script: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}
