import type { CoverInput } from '../../domain/cover/types';

export const PREVIEW_CACHE_MAX_ENTRIES = 6;
export const PREVIEW_CACHE_MAX_BYTES = 3 * 1024 * 1024;

interface PreviewCacheEntry {
  svg: string;
  bytes: number;
}

export function createPreviewCacheKey(input: CoverInput): string | null {
  if (input.frameId === 'custom') {
    return null;
  }
  return JSON.stringify([
    input.school,
    input.grade,
    input.subjects,
    input.name,
    input.year,
    input.frameId,
    input.paperSize,
    input.fontSizePt,
    input.textGapPt,
    input.textColor,
  ]);
}

export class PreviewCache {
  private readonly entries = new Map<string, PreviewCacheEntry>();
  private totalBytes = 0;

  constructor(
    private readonly maxEntries = PREVIEW_CACHE_MAX_ENTRIES,
    private readonly maxBytes = PREVIEW_CACHE_MAX_BYTES,
  ) {}

  get(key: string): string | undefined {
    const entry = this.entries.get(key);
    if (!entry) {
      return undefined;
    }
    // Refresh recency for LRU eviction.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.svg;
  }

  set(key: string, svg: string): void {
    const bytes = svg.length * 2;
    if (bytes > this.maxBytes) {
      return;
    }
    const existing = this.entries.get(key);
    if (existing) {
      this.totalBytes -= existing.bytes;
      this.entries.delete(key);
    }
    this.entries.set(key, { svg, bytes });
    this.totalBytes += bytes;
    while (this.entries.size > this.maxEntries || this.totalBytes > this.maxBytes) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      const entry = this.entries.get(oldest);
      if (entry) {
        this.totalBytes -= entry.bytes;
      }
      this.entries.delete(oldest);
    }
  }

  clear(): void {
    this.entries.clear();
    this.totalBytes = 0;
  }

  get size(): number {
    return this.entries.size;
  }

  get bytes(): number {
    return this.totalBytes;
  }
}
