import { describe, expect, it } from 'vite-plus/test';
import {
  CUSTOM_FRAME_ID,
  CUSTOM_FRAME_VIRTUAL_PATHS,
  DEFAULT_FRAME_ID,
  FRAME_MANIFEST,
  FRAME_MAX_BYTES,
  getCustomFrameVirtualPath,
  getFrameAsset,
  isFrameId,
} from '../../src/cover/frames';

describe('frame manifest', () => {
  it('contains exactly 10 unique frames with preserved labels', () => {
    expect(FRAME_MANIFEST).toHaveLength(10);
    expect(new Set(FRAME_MANIFEST.map((frame) => frame.id)).size).toBe(10);
    expect(FRAME_MANIFEST.map((frame) => frame.label)).toEqual(
      Array.from({ length: 10 }, (_, index) => `ប្រភេទ ${index + 1}`),
    );
    expect(DEFAULT_FRAME_ID).toBe('frame-1');
    expect(CUSTOM_FRAME_ID).toBe('custom');
    expect(FRAME_MAX_BYTES).toBe(2 * 1024 * 1024);
  });

  it('maps every id to an allowlisted virtual path and MIME type', () => {
    for (const frame of FRAME_MANIFEST) {
      expect(frame.url.length).toBeGreaterThan(0);
      expect(frame.virtualPath).toBe(
        `/assets/frames/${frame.id}.${frame.mime === 'image/svg+xml' ? 'svg' : 'png'}`,
      );
      expect(getFrameAsset(frame.id)).toBe(frame);
      expect(isFrameId(frame.id)).toBe(true);
    }
  });

  it('rejects unknown frame ids', () => {
    expect(isFrameId('frame-11')).toBe(false);
    expect(isFrameId('custom')).toBe(false);
    expect(isFrameId(undefined)).toBe(false);
    expect(() => getFrameAsset('frame-11' as never)).toThrow();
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
