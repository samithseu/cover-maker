import { describe, expect, it } from 'vite-plus/test';
import {
  CUSTOM_FRAME_ID,
  CUSTOM_FRAME_VIRTUAL_PATHS,
  FRAME_CATALOG,
  getCustomFrameVirtualPath,
  getFrameDescriptor,
  isFrameId,
} from '../../../../src/domain/cover/frames';
import {
  DEFAULT_FRAME_ID,
  FRAME_MANIFEST,
  getFrameAsset,
} from '../../../../src/shared/assets/frameAssets';

describe('pure frame catalog', () => {
  it('contains exactly 10 unique frozen entries with preserved labels and virtual paths', () => {
    expect(FRAME_CATALOG).toHaveLength(10);
    expect(Object.isFrozen(FRAME_CATALOG)).toBe(true);
    expect(new Set(FRAME_CATALOG.map((frame) => frame.id)).size).toBe(10);
    expect(FRAME_CATALOG.map((frame) => frame.label)).toEqual(
      Array.from({ length: 10 }, (_, index) => `ប្រភេទ ${index + 1}`),
    );
    expect(CUSTOM_FRAME_ID).toBe('custom');
    expect(DEFAULT_FRAME_ID).toBe('frame-1');

    for (const frame of FRAME_CATALOG) {
      expect(frame.virtualPath).toBe(
        `/assets/frames/${frame.id}.${frame.mime === 'image/svg+xml' ? 'svg' : 'png'}`,
      );
      expect(getFrameDescriptor(frame.id)).toBe(frame);
      expect(isFrameId(frame.id)).toBe(true);
    }
  });

  it('rejects unknown frame ids including custom', () => {
    expect(isFrameId('frame-11')).toBe(false);
    expect(isFrameId('custom')).toBe(false);
    expect(isFrameId(undefined)).toBe(false);
    expect(() => getFrameDescriptor('frame-11' as never)).toThrow();
  });

  it('exposes fixed virtual paths for custom PNG/JPEG frames', () => {
    expect(CUSTOM_FRAME_VIRTUAL_PATHS).toEqual({
      'image/png': '/assets/frames/custom-frame.png',
      'image/jpeg': '/assets/frames/custom-frame.jpg',
    });
    expect(getCustomFrameVirtualPath('image/png')).toBe('/assets/frames/custom-frame.png');
    expect(getCustomFrameVirtualPath('image/jpeg')).toBe('/assets/frames/custom-frame.jpg');
    expect(() => getCustomFrameVirtualPath('image/svg+xml' as never)).toThrow();
  });
});

describe('frame asset manifest adapter', () => {
  it('maps catalog entries to resolved URLs with preserved identities', () => {
    expect(FRAME_MANIFEST).toHaveLength(10);
    expect(Object.isFrozen(FRAME_MANIFEST)).toBe(true);
    for (const frame of FRAME_MANIFEST) {
      expect(frame.url.length).toBeGreaterThan(0);
      expect(frame.virtualPath).toBe(getFrameDescriptor(frame.id).virtualPath);
      expect(frame.mime).toBe(getFrameDescriptor(frame.id).mime);
      expect(getFrameAsset(frame.id)).toBe(frame);
    }
    expect(() => getFrameAsset('frame-11' as never)).toThrow();
  });
});
