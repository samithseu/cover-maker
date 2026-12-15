#!/usr/bin/env node
// Derive static Inter Regular/Bold instances and subset Latin glyphs for Typst 0.14,
// which does not support variable fonts. Requires Python fonttools (pip install fonttools).
//
// Usage: scripts/maintenance/derive-inter-static.ts [/path/to/InterVariable.ttf]
// The generated fonts/inter-regular.ttf and fonts/inter-bold.ttf are committed, so
// this script is only needed when regenerating them.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status ?? 'signal'}): ${command} ${args.join(' ')}`);
  }
}

export interface DeriveInterStaticOptions {
  source: string;
  root?: string;
}

export function deriveInterStatic(options: DeriveInterStaticOptions): void {
  const root = options.root ?? projectRoot;
  const src = options.source;
  if (!existsSync(src)) {
    throw new Error(`Variable Inter source not found: ${src}`);
  }
  const tmp = mkdtempSync(path.join(tmpdir(), 'cover-maker-inter-'));
  const unicodeRange = 'U+0020-007E,U+00A0-00FF,U+2010-2027,U+2030-205E';

  try {
    for (const [weight, name] of [
      ['400', 'regular'],
      ['700', 'bold'],
    ] as const) {
      const fullPath = path.join(tmp, `inter-${name}-full.ttf`);
      run('python3', [
        '-m',
        'fontTools.varLib.instancer',
        src,
        `wght=${weight}`,
        '--static',
        '--update-name-table',
        '-o',
        fullPath,
      ]);
      run('pyftsubset', [
        fullPath,
        `--unicodes=${unicodeRange}`,
        '--layout-features=*',
        '--name-IDs=*',
        '--name-legacy',
        '--notdef-outline',
        `--output-file=${path.join(root, `fonts/inter-${name}.ttf`)}`,
      ]);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : undefined;

if (invokedPath === import.meta.url) {
  const src = process.argv[2] ?? path.join(projectRoot, 'fonts/InterVariable.ttf');
  if (!existsSync(src)) {
    console.error(`Variable Inter source not found: ${src}`);
    console.error('Pass an Inter variable TTF path as the first argument.');
    process.exit(1);
  }
  try {
    deriveInterStatic({ source: src });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
