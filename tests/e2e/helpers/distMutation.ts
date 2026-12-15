import { readFile, writeFile } from 'node:fs/promises';

export interface DistFileMutation {
  filePath: string;
  mutate: (original: Buffer) => Buffer | string | Promise<Buffer | string>;
}

/**
 * Apply temporary dist mutations, run the test body, and always restore every
 * touched file with a byte-for-byte integrity check.
 */
export async function withDistFileMutations<T>(
  mutations: readonly DistFileMutation[],
  run: () => Promise<T>,
): Promise<T> {
  const originals = new Map<string, Buffer>();
  const captured: string[] = [];
  let result: T | undefined;
  let caught: unknown;
  let hasError = false;
  const restoreErrors: string[] = [];

  try {
    for (const mutation of mutations) {
      const original = await readFile(mutation.filePath);
      originals.set(mutation.filePath, original);
      captured.push(mutation.filePath);
      const next = await mutation.mutate(original);
      await writeFile(mutation.filePath, next);
    }
    result = await run();
  } catch (error) {
    hasError = true;
    caught = error;
  } finally {
    for (const filePath of captured) {
      const original = originals.get(filePath);
      if (!original) {
        continue;
      }
      await writeFile(filePath, original);
      const restored = await readFile(filePath);
      if (!restored.equals(original)) {
        restoreErrors.push(filePath);
      }
    }
  }

  if (restoreErrors.length > 0) {
    throw new Error(`Failed to restore dist files after mutation: ${restoreErrors.join(', ')}`);
  }
  if (hasError) {
    throw caught;
  }
  return result as T;
}
