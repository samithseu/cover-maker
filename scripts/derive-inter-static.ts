#!/usr/bin/env node
// Derive static Inter Regular/Bold instances and subset Latin glyphs for Typst 0.14,
// which does not support variable fonts. Requires Python fonttools (pip install fonttools).
//
// Usage: scripts/derive-inter-static.ts [/path/to/InterVariable.ttf]
// The generated fonts/inter-regular.ttf and fonts/inter-bold.ttf are committed, so
// this script is only needed when regenerating them.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, '..');
const src = process.argv[2] ?? path.join(root, 'fonts/InterVariable.ttf');

if (!existsSync(src)) {
  console.error(`Variable Inter source not found: ${src}`);
  console.error('Pass an Inter variable TTF path as the first argument.');
  process.exit(1);
}

const tmp = mkdtempSync(path.join(tmpdir(), 'cover-maker-inter-'));

function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status ?? 'signal'}): ${command} ${args.join(' ')}`);
  }
}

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
