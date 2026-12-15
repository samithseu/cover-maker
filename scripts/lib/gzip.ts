import { gzipSync } from 'node:zlib';

export function gzipSize(bytes: Uint8Array): number {
  return gzipSync(bytes, { level: 9 }).length;
}

export function formatBytes(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} KB`;
}
