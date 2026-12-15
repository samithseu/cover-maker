import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { walk } from '../../lib/files';
import type { DistCheckContext } from './context';

export const FORBIDDEN_SOURCE_PATTERNS: ReadonlyArray<{
  label: string;
  pattern: RegExp;
}> = [
  { label: 'v-html', pattern: /\bv-html\b/ },
  { label: 'innerHTML', pattern: /\binnerHTML\b/ },
  { label: 'outerHTML', pattern: /\bouterHTML\b/ },
  { label: 'insertAdjacentHTML', pattern: /\binsertAdjacentHTML\b/ },
  { label: 'document.write', pattern: /\bdocument\.write\s*\(/ },
  { label: 'window.print', pattern: /\bwindow\.print\s*\(/ },
  { label: 'Flaticon CDN', pattern: /cdn-icons-png\.flaticon\.com/ },
  { label: 'external jsdelivr', pattern: /cdn\.jsdelivr\.net/ },
  { label: 'legacy vendored Vue', pattern: /vendor.*vue\.js/i },
];

const LEGACY_FILES = ['vue.js', 'script.js', 'style.css', 'fonts/inter-varfont.ttf'];

export async function runSourcePolicyChecks(context: DistCheckContext): Promise<void> {
  const sourceDir = path.join(context.root, 'src');
  let sourceFiles: string[] = [];
  if (!existsSync(sourceDir)) {
    context.fail('Missing src directory');
  } else {
    sourceFiles = await walk(sourceDir);
  }
  const indexHtmlPath = path.join(context.root, 'index.html');
  if (existsSync(indexHtmlPath)) {
    sourceFiles.push(indexHtmlPath);
  }
  for (const file of sourceFiles) {
    const bytes = await readFile(file);
    const text = bytes.toString('latin1');
    for (const { label, pattern } of FORBIDDEN_SOURCE_PATTERNS) {
      if (pattern.test(text)) {
        context.fail(`Forbidden pattern (${label}) found in ${path.relative(context.root, file)}`);
      }
    }
  }
  for (const legacy of LEGACY_FILES) {
    if (existsSync(path.join(context.root, legacy))) {
      context.fail(`Legacy file still exists: ${legacy}`);
    }
  }
}
