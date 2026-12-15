import { readdir } from 'node:fs/promises';
import path from 'node:path';

export function resolveContainedPath(root: string, relative: string): string | null {
  if (!relative || path.isAbsolute(relative)) {
    return null;
  }
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, relative);
  if (
    resolved !== resolvedRoot &&
    !resolved.startsWith(
      resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`,
    )
  ) {
    return null;
  }
  return resolved;
}

export async function listFiles(dir: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(path.join(dir, prefix), { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await listFiles(dir, relative)));
    } else {
      files.push(relative);
    }
  }
  return files.sort();
}

export async function walk(dir: string): Promise<string[]> {
  return (await listFiles(dir)).map((relative) => path.join(dir, relative));
}
