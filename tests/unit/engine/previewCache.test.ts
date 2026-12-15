import { describe, expect, it } from 'vite-plus/test';
import {
  PREVIEW_CACHE_MAX_BYTES,
  PREVIEW_CACHE_MAX_ENTRIES,
  PreviewCache,
  createPreviewCacheKey,
} from '../../../src/engine/cache/previewCache';
import type { CoverInput } from '../../../src/domain/cover/types';

const baseInput: CoverInput = {
  school: 'School',
  grade: '11J',
  subjects: ['Math', 'Khmer'],
  name: 'Sokha',
  year: '2025 - 2026',
  frameId: 'frame-1',
  customFrame: null,
  paperSize: 'a5',
  fontSizePt: 20,
  textGapPt: 0,
  textColor: '#000000',
};

describe('preview cache', () => {
  it('creates deterministic keys that include every render-affecting field', () => {
    const key = createPreviewCacheKey(baseInput);
    expect(key).not.toBeNull();
    expect(createPreviewCacheKey({ ...baseInput, subjects: [...baseInput.subjects] })).toBe(key);

    const variants: CoverInput[] = [
      { ...baseInput, school: 'Other School' },
      { ...baseInput, grade: '12A' },
      { ...baseInput, subjects: ['Math'] },
      { ...baseInput, name: 'Other' },
      { ...baseInput, year: '2026 - 2027' },
      { ...baseInput, frameId: 'frame-2' },
      { ...baseInput, paperSize: 'a4' },
      { ...baseInput, fontSizePt: 24 },
      { ...baseInput, textGapPt: 4 },
      { ...baseInput, textColor: '#ff0000' },
    ];
    for (const variant of variants) {
      expect(createPreviewCacheKey(variant)).not.toBe(key);
    }
  });

  it('never caches custom frames', () => {
    const customInput: CoverInput = {
      ...baseInput,
      frameId: 'custom',
      customFrame: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'frame.png',
        mime: 'image/png',
        bytes: new Uint8Array([1, 2, 3]),
        width: 100,
        height: 100,
        sizeBytes: 3,
      },
    };
    expect(createPreviewCacheKey(customInput)).toBeNull();
    expect(
      createPreviewCacheKey({ ...customInput, frameId: 'frame-1', customFrame: null }),
    ).not.toBeNull();
  });

  it('evicts the least recently used entry when the entry limit is reached', () => {
    const cache = new PreviewCache(2, 10_000);
    cache.set('a', '<svg>a</svg>');
    cache.set('b', '<svg>b</svg>');
    expect(cache.get('a')).toBe('<svg>a</svg>');
    cache.set('c', '<svg>c</svg>');

    expect(cache.size).toBe(2);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe('<svg>a</svg>');
    expect(cache.get('c')).toBe('<svg>c</svg>');
  });

  it('enforces the byte limit and skips oversized single entries', () => {
    const cache = new PreviewCache(10, 15);
    cache.set('a', '12345');
    cache.set('b', '67890');
    expect(cache.size).toBe(1);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBe('67890');
    expect(cache.bytes).toBe(10);

    cache.set('huge', 'x'.repeat(20));
    expect(cache.size).toBe(1);
    expect(cache.get('huge')).toBeUndefined();
    expect(cache.bytes).toBe(10);
  });

  it('replaces existing keys without double-counting and clears all state', () => {
    const cache = new PreviewCache(2, 100);
    cache.set('a', 'first');
    cache.set('a', 'second');
    expect(cache.size).toBe(1);
    expect(cache.bytes).toBe('second'.length * 2);
    expect(cache.get('a')).toBe('second');

    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.bytes).toBe(0);
    expect(cache.get('a')).toBeUndefined();
  });

  it('exposes the documented defaults', () => {
    expect(PREVIEW_CACHE_MAX_ENTRIES).toBe(6);
    expect(PREVIEW_CACHE_MAX_BYTES).toBe(3 * 1024 * 1024);
  });
});
