import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { BUDGETS, type BudgetSpec } from '../../config/budgets';
import { collectTags } from '../../lib/html';
import { listFiles } from '../../lib/files';
import { gzipSize } from '../../lib/gzip';
import { resolveDistUrl, type DistCheckContext } from './context';

function measureBytes(bytes: Uint8Array, budget: BudgetSpec) {
  const gzipBytes = gzipSize(bytes);
  const measuredBytes = budget.gzip ? gzipBytes : bytes.byteLength;
  return {
    rawBytes: bytes.byteLength,
    gzipBytes,
    measuredBytes,
    budgetBytes: budget.bytes,
    headroomBytes: budget.bytes - measuredBytes,
  };
}

export async function runBudgetChecks(context: DistCheckContext): Promise<void> {
  if (context.indexHtml !== null) {
    const html = context.indexHtml;
    const entryScripts = collectTags(html, 'script')
      .filter(
        (tag) =>
          (tag.attrs.type ?? '').toLowerCase() === 'module' &&
          typeof tag.attrs.src === 'string' &&
          tag.attrs.src.length > 0,
      )
      .map((tag) => tag.attrs.src as string);
    const entryStyles = collectTags(html, 'link')
      .filter((tag) => (tag.attrs.rel ?? '').toLowerCase().split(/\s+/).includes('stylesheet'))
      .map((tag) => tag.attrs.href ?? '')
      .filter((href) => href.length > 0);
    if (entryScripts.length === 0) {
      context.fail('No entry module script found in dist/index.html');
    }
    if (entryStyles.length === 0) {
      context.fail('No stylesheet found in dist/index.html');
    }
    let initialRawBytes = 0;
    let initialGzipBytes = 0;
    let hasAllEntries = entryScripts.length > 0 && entryStyles.length > 0;
    for (const ref of [...entryScripts, ...entryStyles]) {
      const resolved = resolveDistUrl(context, ref);
      if (!resolved || !existsSync(resolved)) {
        if (resolved) {
          context.fail(`Referenced entry asset missing: ${ref}`);
        }
        hasAllEntries = false;
        continue;
      }
      const bytes = await readFile(resolved);
      initialRawBytes += bytes.byteLength;
      initialGzipBytes += gzipSize(bytes);
    }
    if (hasAllEntries) {
      context.stats.initial = {
        rawBytes: initialRawBytes,
        gzipBytes: initialGzipBytes,
        measuredBytes: initialGzipBytes,
        budgetBytes: BUDGETS.initial.bytes,
        headroomBytes: BUDGETS.initial.bytes - initialGzipBytes,
      };
      if (initialGzipBytes > BUDGETS.initial.bytes) {
        context.fail(
          `Initial JS+CSS gzip size ${initialGzipBytes} bytes exceeds budget ${BUDGETS.initial.bytes} bytes`,
        );
      }
    }
  }

  const assetDir = path.join(context.distDir, 'assets');
  let assetFiles: string[] = [];
  try {
    assetFiles = (await listFiles(assetDir)).map((file) => path.join(assetDir, file));
  } catch {
    // Missing assets directory is reported by the asset check.
  }
  const compilerWorker = assetFiles.find((file) =>
    /^compiler\.worker-.*\.js$/.test(path.basename(file)),
  );
  if (!compilerWorker) {
    context.fail('Compiler worker JS artifact not found in dist/assets');
  } else {
    const bytes = await readFile(compilerWorker);
    const measurement = measureBytes(bytes, BUDGETS.compilerWorker);
    context.stats.compilerWorker = measurement;
    if (measurement.measuredBytes > BUDGETS.compilerWorker.bytes) {
      context.fail(
        `Compiler worker gzip size ${measurement.measuredBytes} bytes exceeds budget ${BUDGETS.compilerWorker.bytes} bytes`,
      );
    }
  }
  const rendererChunk = assetFiles.find((file) => /^renderer-.*\.js$/.test(path.basename(file)));
  if (!rendererChunk) {
    context.fail('Renderer lazy chunk JS artifact not found in dist/assets');
  } else {
    const bytes = await readFile(rendererChunk);
    const measurement = measureBytes(bytes, BUDGETS.rendererChunk);
    context.stats.rendererChunk = measurement;
    if (measurement.measuredBytes > BUDGETS.rendererChunk.bytes) {
      context.fail(
        `Renderer chunk gzip size ${measurement.measuredBytes} bytes exceeds budget ${BUDGETS.rendererChunk.bytes} bytes`,
      );
    }
  }

  const ogPath = path.join(context.distDir, 'og-image.png');
  if (existsSync(ogPath)) {
    const bytes = await readFile(ogPath);
    const measurement = measureBytes(bytes, BUDGETS.ogImage);
    context.stats.ogImage = measurement;
    if (measurement.measuredBytes > BUDGETS.ogImage.bytes) {
      context.fail(
        `OG image size ${measurement.measuredBytes} bytes exceeds budget ${BUDGETS.ogImage.bytes} bytes`,
      );
    }
  }
}
