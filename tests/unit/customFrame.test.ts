import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  CUSTOM_FRAME_LIMITS,
  readCustomFrameFile,
  sanitizeFrameName,
  sniffImageMime,
  validateCustomFrameMeta,
} from '../../src/cover/customFrame';
import { FRAME_MAX_BYTES } from '../../src/cover/frames';
import type { CustomFrameAsset } from '../../src/cover/types';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function makeAsset(overrides: Partial<CustomFrameAsset> = {}): CustomFrameAsset {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'frame.png',
    mime: 'image/png',
    bytes: PNG_BYTES,
    width: 128,
    height: 128,
    sizeBytes: PNG_BYTES.byteLength,
    ...overrides,
  };
}

function mockBitmap(width: number, height: number) {
  const close = vi.fn();
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width, height, close })),
  );
  return { close };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('custom frame sniffing and metadata', () => {
  it('shares the frame size limit and exposes bounded limits', () => {
    expect(CUSTOM_FRAME_LIMITS.maxBytes).toBe(FRAME_MAX_BYTES);
    expect(CUSTOM_FRAME_LIMITS.maxBytes).toBe(2_097_152);
    expect(CUSTOM_FRAME_LIMITS.minDimension).toBe(64);
    expect(CUSTOM_FRAME_LIMITS.maxDimension).toBe(4096);
    expect(CUSTOM_FRAME_LIMITS.maxPixels).toBe(16_777_216);
    expect(CUSTOM_FRAME_LIMITS.nameMax).toBe(80);
    expect(CUSTOM_FRAME_LIMITS.mimes).toEqual(['image/png', 'image/jpeg']);
  });

  it('sniffs PNG and JPEG magic bytes only', () => {
    expect(sniffImageMime(PNG_BYTES)).toBe('image/png');
    expect(sniffImageMime(JPEG_BYTES)).toBe('image/jpeg');
    expect(sniffImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(
      sniffImageMime(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')),
    ).toBeNull();
    expect(sniffImageMime(new TextEncoder().encode('GIF89a'))).toBeNull();
    expect(
      sniffImageMime(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50])),
    ).toBeNull();
  });

  it('sanitizes display names of path separators, control chars, and length', () => {
    expect(sanitizeFrameName('../../evil/name.png')).toBe('name.png');
    expect(sanitizeFrameName('C:\\temp\\my-frame.jpg')).toBe('my-frame.jpg');
    expect(sanitizeFrameName('bad\u0000\nname.png')).toBe('badname.png');
    expect(sanitizeFrameName('a'.repeat(100))).toHaveLength(80);
    expect(sanitizeFrameName('')).toBe('custom-frame');
    expect(sanitizeFrameName(42)).toBe('custom-frame');
  });

  it('validates complete custom frame metadata', () => {
    expect(validateCustomFrameMeta(makeAsset())).toBe(true);
    expect(
      validateCustomFrameMeta(
        makeAsset({ mime: 'image/jpeg', bytes: JPEG_BYTES, sizeBytes: JPEG_BYTES.byteLength }),
      ),
    ).toBe(true);

    expect(validateCustomFrameMeta(null)).toBe(false);
    expect(validateCustomFrameMeta([])).toBe(false);
    expect(validateCustomFrameMeta(makeAsset({ id: 'short' }))).toBe(false);
    expect(validateCustomFrameMeta(makeAsset({ name: '../evil.png' }))).toBe(false);
    expect(validateCustomFrameMeta(makeAsset({ name: '' }))).toBe(false);
    expect(validateCustomFrameMeta(makeAsset({ name: 'n'.repeat(81) }))).toBe(false);
    expect(validateCustomFrameMeta(makeAsset({ mime: 'image/jpeg' }))).toBe(false);
    expect(validateCustomFrameMeta(makeAsset({ bytes: new Uint8Array(), sizeBytes: 0 }))).toBe(
      false,
    );
    expect(
      validateCustomFrameMeta(
        makeAsset({
          bytes: new Uint8Array(CUSTOM_FRAME_LIMITS.maxBytes + 1),
          sizeBytes: CUSTOM_FRAME_LIMITS.maxBytes + 1,
        }),
      ),
    ).toBe(false);
    expect(validateCustomFrameMeta(makeAsset({ sizeBytes: 999 }))).toBe(false);
    expect(validateCustomFrameMeta(makeAsset({ width: 63 }))).toBe(false);
    expect(validateCustomFrameMeta(makeAsset({ height: 4097 }))).toBe(false);
    expect(validateCustomFrameMeta(makeAsset({ width: 64.5 }))).toBe(false);
    expect(validateCustomFrameMeta(makeAsset({ width: 4096, height: 4096 }))).toBe(true);
    expect(validateCustomFrameMeta(makeAsset({ bytes: new Uint8Array([1, 2, 3]) }))).toBe(false);
  });
});

describe('readCustomFrameFile', () => {
  it('accepts valid PNG and JPEG files and closes decoded bitmaps', async () => {
    const { close } = mockBitmap(256, 128);
    const png = new File([PNG_BYTES], '../../my frame.png', { type: 'image/png' });
    const pngResult = await readCustomFrameFile(png);
    expect(pngResult.ok).toBe(true);
    if (pngResult.ok) {
      expect(pngResult.asset.name).toBe('my frame.png');
      expect(pngResult.asset.mime).toBe('image/png');
      expect(pngResult.asset.width).toBe(256);
      expect(pngResult.asset.height).toBe(128);
      expect(pngResult.asset.sizeBytes).toBe(PNG_BYTES.byteLength);
      expect(pngResult.asset.id).toMatch(/^[a-f0-9-]{36}$/i);
      expect(validateCustomFrameMeta(pngResult.asset)).toBe(true);
    }
    expect(close).toHaveBeenCalledTimes(1);

    const jpeg = new File([JPEG_BYTES], 'photo.jpg', { type: '' });
    const jpegResult = await readCustomFrameFile(jpeg);
    expect(jpegResult.ok).toBe(true);
    if (jpegResult.ok) {
      expect(jpegResult.asset.mime).toBe('image/jpeg');
    }
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('rejects unsupported, mismatched, oversized, and corrupt files with Khmer errors', async () => {
    mockBitmap(256, 256);
    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'frame.svg', {
      type: 'image/svg+xml',
    });
    const svgResult = await readCustomFrameFile(svg);
    expect(svgResult.ok).toBe(false);
    if (!svgResult.ok) expect(svgResult.error).toMatch(/[\u1780-\u17ff]/);

    const mismatch = new File([PNG_BYTES], 'fake.jpg', { type: 'image/jpeg' });
    expect((await readCustomFrameFile(mismatch)).ok).toBe(false);

    const gif = new File([new TextEncoder().encode('GIF89a')], 'a.gif', { type: 'image/gif' });
    expect((await readCustomFrameFile(gif)).ok).toBe(false);

    const webp = new File(
      [new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50])],
      'a.webp',
      { type: 'image/webp' },
    );
    expect((await readCustomFrameFile(webp)).ok).toBe(false);

    const oversized = new File([new Uint8Array(CUSTOM_FRAME_LIMITS.maxBytes + 1)], 'big.png', {
      type: 'image/png',
    });
    expect((await readCustomFrameFile(oversized)).ok).toBe(false);

    const empty = new File([], 'empty.png', { type: 'image/png' });
    expect((await readCustomFrameFile(empty)).ok).toBe(false);
  });

  it('rejects corrupt images and dimension/pixel limit violations while closing bitmaps', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => {
        throw new Error('decode failed');
      }),
    );
    const corrupt = new File([PNG_BYTES], 'corrupt.png', { type: 'image/png' });
    const corruptResult = await readCustomFrameFile(corrupt);
    expect(corruptResult.ok).toBe(false);
    if (!corruptResult.ok) expect(corruptResult.error).toMatch(/[\u1780-\u17ff]/);

    const { close } = mockBitmap(63, 128);
    const tooSmall = new File([PNG_BYTES], 'small.png', { type: 'image/png' });
    expect((await readCustomFrameFile(tooSmall)).ok).toBe(false);
    expect(close).toHaveBeenCalledTimes(1);

    const large = mockBitmap(4097, 100);
    const tooLarge = new File([PNG_BYTES], 'large.png', { type: 'image/png' });
    expect((await readCustomFrameFile(tooLarge)).ok).toBe(false);
    expect(large.close).toHaveBeenCalledTimes(1);

    const maxPixels = mockBitmap(4096, 4096);
    const maxPixelsFile = new File([PNG_BYTES], 'max.png', { type: 'image/png' });
    const maxPixelsResult = await readCustomFrameFile(maxPixelsFile);
    expect(maxPixelsResult.ok).toBe(true);
    expect(maxPixels.close).toHaveBeenCalledTimes(1);

    const huge = mockBitmap(8192, 100);
    const hugeFile = new File([PNG_BYTES], 'huge.png', { type: 'image/png' });
    expect((await readCustomFrameFile(hugeFile)).ok).toBe(false);
    expect(huge.close).toHaveBeenCalledTimes(1);
  });
});
