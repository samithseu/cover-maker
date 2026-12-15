import { resolveContainedPath } from '../../lib/files';

export interface BudgetMeasurement {
  rawBytes: number;
  gzipBytes: number;
  measuredBytes: number;
  budgetBytes: number;
  headroomBytes: number;
}

export interface DistCheckStats {
  initial?: BudgetMeasurement;
  compilerWorker?: BudgetMeasurement;
  rendererChunk?: BudgetMeasurement;
  serviceWorker?: BudgetMeasurement;
  ogImage?: BudgetMeasurement;
  wasmAssets: number;
}

export interface DistCheckContext {
  readonly root: string;
  readonly distDir: string;
  readonly basePath: string;
  readonly siteUrl: string;
  readonly ogImageUrl: string;
  readonly indexHtml: string | null;
  readonly errors: string[];
  readonly stats: DistCheckStats;
  fail(message: string): void;
}

export function resolveDistUrl(context: DistCheckContext, url: string): string | null {
  if (!url.startsWith(context.basePath)) {
    context.fail(`Asset URL does not start with configured base ${context.basePath}: ${url}`);
    return null;
  }
  let relative: string;
  try {
    relative = decodeURIComponent(url.slice(context.basePath.length));
  } catch {
    context.fail(`Asset URL has invalid encoding: ${url}`);
    return null;
  }
  if (!relative || relative.startsWith('/') || relative.includes('\\')) {
    context.fail(`Asset URL is invalid or escapes dist: ${url}`);
    return null;
  }
  const resolved = resolveContainedPath(context.distDir, relative);
  if (!resolved) {
    context.fail(`Asset URL escapes dist directory: ${url}`);
    return null;
  }
  return resolved;
}
