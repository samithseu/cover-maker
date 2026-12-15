import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizeBasePath, resolveBasePath } from '../lib/basePath';
import { formatBytes } from '../lib/gzip';
import { resolveSiteUrl } from '../lib/siteUrl';
import { runAssetChecks } from './checks/assets';
import { runBudgetChecks } from './checks/budgets';
import type { BudgetMeasurement, DistCheckContext, DistCheckStats } from './checks/context';
import { runCspChecks } from './checks/csp';
import { runDistScan } from './checks/distScan';
import { runManifestChecks } from './checks/manifest';
import { runMetadataChecks } from './checks/metadata';
import { runSeoFileChecks } from './checks/seoFiles';
import { runServiceWorkerChecks } from './checks/serviceWorker';
import { runSourcePolicyChecks } from './checks/sourcePolicy';

export type { BudgetMeasurement, DistCheckStats };

export interface DistCheckOptions {
  root?: string;
  distDir?: string;
  basePath?: string;
  siteUrl?: string;
}

export interface DistCheckResult {
  errors: string[];
  stats: DistCheckStats;
}

function formatBudgetLine(
  label: string,
  measurement: BudgetMeasurement,
  gzipBudget: boolean,
): string {
  const headroom = `${measurement.headroomBytes < 0 ? '-' : ''}${formatBytes(
    Math.abs(measurement.headroomBytes),
  )}`;
  return `  ${label}: ${formatBytes(measurement.rawBytes)} raw / ${formatBytes(
    measurement.gzipBytes,
  )} gzip (budget ${formatBytes(measurement.budgetBytes)} ${
    gzipBudget ? 'gzip' : 'raw'
  }, headroom ${headroom})`;
}

export function formatDistCheckSuccess(stats: DistCheckStats): string {
  const lines = ['dist checks passed:'];
  if (stats.initial) {
    lines.push(formatBudgetLine('Initial JS+CSS', stats.initial, true));
  }
  if (stats.compilerWorker) {
    lines.push(formatBudgetLine('Compiler worker', stats.compilerWorker, true));
  }
  if (stats.rendererChunk) {
    lines.push(formatBudgetLine('Renderer chunk', stats.rendererChunk, true));
  }
  if (stats.serviceWorker) {
    lines.push(formatBudgetLine('Service worker', stats.serviceWorker, true));
  }
  if (stats.ogImage) {
    lines.push(formatBudgetLine('OG image', stats.ogImage, false));
  }
  lines.push(
    `  ${stats.wasmAssets} separate WASM assets, strict CSP, metadata/SEO, exact SW render/allowlist, no forbidden source/dist patterns.`,
  );
  return lines.join('\n');
}

export async function runDistChecks(options: DistCheckOptions = {}): Promise<DistCheckResult> {
  const errors: string[] = [];
  const fail = (message: string): void => {
    errors.push(message);
  };
  const root = path.resolve(options.root ?? process.cwd());
  const distDir = options.distDir ? path.resolve(root, options.distDir) : path.join(root, 'dist');
  let basePath: string;
  try {
    basePath =
      options.basePath !== undefined
        ? normalizeBasePath(options.basePath)
        : resolveBasePath(process.env.VITE_BASE_PATH);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
    basePath = '/cover-maker/';
  }
  let siteUrl: string;
  try {
    siteUrl = resolveSiteUrl(options.siteUrl ?? process.env.VITE_SITE_URL);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
    siteUrl = resolveSiteUrl(undefined);
  }
  const stats: DistCheckStats = { wasmAssets: 0 };
  if (!existsSync(distDir)) {
    fail('dist/ does not exist. Run `npm run build` first.');
    return { errors, stats };
  }
  let indexHtml: string | null = null;
  try {
    indexHtml = await readFile(path.join(distDir, 'index.html'), 'utf8');
  } catch {
    fail('Missing dist/index.html');
  }
  const context: DistCheckContext = {
    root,
    distDir,
    basePath,
    siteUrl,
    ogImageUrl: new URL('og-image.png', siteUrl).href,
    indexHtml,
    errors,
    stats,
    fail,
  };
  runCspChecks(context);
  runMetadataChecks(context);
  await runAssetChecks(context);
  await runManifestChecks(context);
  await runSeoFileChecks(context);
  await runServiceWorkerChecks(context);
  await runBudgetChecks(context);
  await runDistScan(context);
  await runSourcePolicyChecks(context);
  return { errors, stats };
}

async function main(): Promise<void> {
  try {
    const result = await runDistChecks();
    if (result.errors.length > 0) {
      console.error(`dist checks failed (${result.errors.length}):`);
      for (const error of result.errors) {
        console.error(` - ${error}`);
      }
      process.exitCode = 1;
      return;
    }
    console.log(formatDistCheckSuccess(result.stats));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : undefined;

if (invokedPath === import.meta.url) {
  void main();
}
