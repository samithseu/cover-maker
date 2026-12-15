import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vite-plus/test';
import { walk } from '../../scripts/lib/files';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC_DIR = path.join(ROOT, 'src');

type Layer = 'domain' | 'shared' | 'engine' | 'features' | 'app' | 'pwa' | 'other';

const ALLOWED_EXTERNAL_IMPORTS = new Set([
  'vue',
  '@myriaddreamin/typst.ts',
  '@myriaddreamin/typst.ts/compiler',
  '@myriaddreamin/typst.ts/renderer',
]);

const FORBIDDEN_DOMAIN_GLOBALS = new Set([
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'document',
  'window',
  'navigator',
  'caches',
  'createImageBitmap',
  'FileReader',
  'File',
  'Blob',
  'fetch',
  'process',
  'Buffer',
  'require',
]);

const LEGACY_PATHS = [
  'src/cover',
  'src/typst',
  'src/components',
  'src/composables/useCoverEngine.ts',
  'src/styles.css',
  'scripts/check-dist.ts',
  'scripts/service-worker.ts',
  'scripts/generate-brand-assets.ts',
  'scripts/derive-inter-static.ts',
  'tsconfig.node.json',
];

function normalizeRepoPath(absolutePath: string): string {
  return path.relative(ROOT, absolutePath).split(path.sep).join('/');
}

function layerOf(repoPath: string): Layer {
  if (!repoPath.startsWith('src/')) {
    return 'other';
  }
  const segment = repoPath.split('/')[1];
  if (
    segment === 'domain' ||
    segment === 'shared' ||
    segment === 'engine' ||
    segment === 'features' ||
    segment === 'app' ||
    segment === 'pwa'
  ) {
    return segment;
  }
  return 'other';
}

function isSourceModule(repoPath: string): boolean {
  return repoPath.startsWith('src/') && (repoPath.endsWith('.ts') || repoPath.endsWith('.vue'));
}

function isAssetPath(repoPath: string): boolean {
  return !isSourceModule(repoPath) || repoPath.includes('?');
}

function resolveRelativeImport(fromFile: string, specifier: string): string | null {
  const clean = specifier.split('?')[0]?.split('#')[0] ?? '';
  const base = path.resolve(path.dirname(fromFile), clean);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.vue`,
    `${base}.d.ts`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.vue'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return normalizeRepoPath(candidate);
    }
  }
  return null;
}

interface ParsedModule {
  imports: string[];
  identifiers: Set<string>;
}

function parseModule(sourceText: string, fileName: string): ParsedModule {
  const sourceFile = ts.createSourceFile(
    fileName,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const imports: string[] = [];
  const identifiers = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      imports.push(node.moduleSpecifier.text);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      node.moduleReference.expression &&
      ts.isStringLiteral(node.moduleReference.expression)
    ) {
      imports.push(node.moduleReference.expression.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      imports.push(node.arguments[0].text);
    }
    if (ts.isIdentifier(node)) {
      identifiers.add(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return { imports, identifiers };
}

function extractVueScripts(text: string): string[] {
  const scripts: string[] = [];
  const pattern = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of text.matchAll(pattern)) {
    scripts.push(match[1] ?? '');
  }
  return scripts;
}

async function collectArchitecture() {
  const files = (await walk(SRC_DIR)).filter(
    (file) => file.endsWith('.ts') || file.endsWith('.vue'),
  );
  const modules = new Map<string, ParsedModule[]>();
  const graph = new Map<string, string[]>();
  const violations: string[] = [];

  for (const absoluteFile of files) {
    const repoPath = normalizeRepoPath(absoluteFile);
    const text = await readFile(absoluteFile, 'utf8');
    const blocks = absoluteFile.endsWith('.vue') ? extractVueScripts(text) : [text];
    const parsed = blocks.map((block) => parseModule(block, `${repoPath}.ts`));
    modules.set(repoPath, parsed);
    const layer = layerOf(repoPath);
    const edges: string[] = [];

    for (const block of parsed) {
      for (const specifier of block.imports) {
        const isRelative = specifier.startsWith('.');
        const hasViteQuery = specifier.includes('?url') || specifier.includes('?raw');
        if (!isRelative) {
          if (layer === 'domain') {
            violations.push(`${repoPath}: domain must not import external module "${specifier}"`);
          } else if (hasViteQuery && layer !== 'pwa') {
            // Vite asset imports (for example Typst WASM ?url imports) are allowed.
          } else if ((layer === 'shared' || layer === 'pwa') && specifier.length > 0) {
            violations.push(`${repoPath}: ${layer} must not import external module "${specifier}"`);
          } else if (
            (layer === 'engine' || layer === 'features' || layer === 'app') &&
            !ALLOWED_EXTERNAL_IMPORTS.has(specifier)
          ) {
            violations.push(`${repoPath}: unexpected external import "${specifier}"`);
          }
          continue;
        }
        if (layer === 'domain' && hasViteQuery) {
          violations.push(`${repoPath}: domain must not use Vite asset import "${specifier}"`);
          continue;
        }
        const target = resolveRelativeImport(absoluteFile, specifier);
        if (!target) {
          violations.push(`${repoPath}: unresolved relative import "${specifier}"`);
          continue;
        }
        if (layer === 'domain' && hasViteQuery) {
          violations.push(`${repoPath}: domain must not use Vite asset import "${specifier}"`);
          continue;
        }
        if (layer === 'domain' && !target.startsWith('src/domain/')) {
          violations.push(`${repoPath}: domain import escapes domain layer: "${specifier}"`);
          continue;
        }
        if (layer === 'shared') {
          const allowed =
            target.startsWith('src/domain/') ||
            target.startsWith('src/shared/') ||
            isAssetPath(target) ||
            hasViteQuery;
          if (!allowed) {
            violations.push(`${repoPath}: shared import not allowed: "${specifier}"`);
            continue;
          }
        }
        if (layer === 'engine') {
          const allowed =
            target.startsWith('src/domain/') ||
            target.startsWith('src/shared/') ||
            target.startsWith('src/engine/') ||
            isAssetPath(target) ||
            hasViteQuery;
          if (!allowed) {
            violations.push(`${repoPath}: engine import not allowed: "${specifier}"`);
            continue;
          }
        }
        if (layer === 'features') {
          const allowed =
            target.startsWith('src/domain/') ||
            target.startsWith('src/shared/') ||
            target.startsWith('src/features/') ||
            target === 'src/engine/index.ts' ||
            isAssetPath(target);
          if (target.startsWith('src/engine/') && target !== 'src/engine/index.ts') {
            violations.push(
              `${repoPath}: features must import engine through src/engine/index.ts: "${specifier}"`,
            );
            continue;
          }
          if (!allowed) {
            violations.push(`${repoPath}: features import not allowed: "${specifier}"`);
            continue;
          }
        }
        if (layer === 'app') {
          const allowed =
            target.startsWith('src/domain/') ||
            target.startsWith('src/features/') ||
            target.startsWith('src/app/') ||
            target.startsWith('src/pwa/') ||
            target === 'src/engine/index.ts' ||
            isAssetPath(target);
          if (target.startsWith('src/engine/') && target !== 'src/engine/index.ts') {
            violations.push(
              `${repoPath}: app must import engine through src/engine/index.ts: "${specifier}"`,
            );
            continue;
          }
          if (!allowed) {
            violations.push(`${repoPath}: app import not allowed: "${specifier}"`);
            continue;
          }
        }
        if (layer === 'pwa' && !target.startsWith('src/pwa/') && !isAssetPath(target)) {
          violations.push(`${repoPath}: pwa import not allowed: "${specifier}"`);
          continue;
        }
        if (isSourceModule(target)) {
          edges.push(target);
        }
      }
    }
    graph.set(repoPath, edges);

    if (layer === 'domain') {
      if (text.includes('import.meta')) {
        violations.push(`${repoPath}: domain must not use import.meta`);
      }
      for (const block of parsed) {
        for (const identifier of block.identifiers) {
          if (FORBIDDEN_DOMAIN_GLOBALS.has(identifier)) {
            violations.push(
              `${repoPath}: domain must not reference browser/Node API "${identifier}"`,
            );
          }
        }
      }
    }
  }

  const visitState = new Map<string, 'visiting' | 'visited'>();
  const stack: string[] = [];
  const cycles: string[] = [];
  const detectCycles = (file: string): void => {
    const state = visitState.get(file);
    if (state === 'visited') {
      return;
    }
    if (state === 'visiting') {
      const cycleStart = stack.indexOf(file);
      cycles.push([...stack.slice(cycleStart), file].join(' -> '));
      return;
    }
    visitState.set(file, 'visiting');
    stack.push(file);
    for (const next of graph.get(file) ?? []) {
      detectCycles(next);
    }
    stack.pop();
    visitState.set(file, 'visited');
  };
  for (const file of graph.keys()) {
    detectCycles(file);
  }

  return { modules, graph, violations, cycles, fileCount: files.length };
}

describe('architecture boundaries', () => {
  it('enforces domain purity, layer imports, engine public barrel, and no cycles', async () => {
    const result = await collectArchitecture();
    expect(result.fileCount).toBeGreaterThan(20);
    expect(result.violations).toEqual([]);
    expect(result.cycles).toEqual([]);
  });

  it('removes all legacy paths and facades', () => {
    const existing = LEGACY_PATHS.filter((relative) => existsSync(path.join(ROOT, relative)));
    expect(existing).toEqual([]);
  });

  it('keeps the engine public API behind src/engine/index.ts', async () => {
    const result = await collectArchitecture();
    const featureFiles = [...result.modules.keys()].filter((file) =>
      file.startsWith('src/features/'),
    );
    expect(featureFiles.length).toBeGreaterThan(5);
    for (const file of featureFiles) {
      for (const block of result.modules.get(file) ?? []) {
        for (const specifier of block.imports) {
          if (specifier.startsWith('.')) {
            const target = resolveRelativeImport(path.join(ROOT, file), specifier);
            if (target?.startsWith('src/engine/')) {
              expect(target, `${file} deep engine import`).toBe('src/engine/index.ts');
            }
          }
        }
      }
    }
  });
});
