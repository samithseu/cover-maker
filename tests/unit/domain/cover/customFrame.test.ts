import { describe, expect, it } from 'vite-plus/test';
import {
  readImageDimensions,
  sanitizeFrameName,
  sniffImageMime,
  validateCustomFrameDimensions,
  validateCustomFrameMeta,
} from '../../../../src/domain/cover/customFrame';
import { CUSTOM_FRAME_LIMITS, FRAME_MAX_BYTES } from '../../../../src/domain/cover/limits';
import type { CustomFrameAsset } from '../../../../src/domain/cover/types';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function pngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

function jpegSof(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    (height >> 8) & 0xff,
    height & 0xff,
    (width >> 8) & 0xff,
    width & 0xff,
    0x03,
    0x01,
    0x11,
    0x00,
    0x02,
    0x11,
    0x01,
    0x03,
    0x11,
    0x01,
  ]);
}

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

describe('pure custom frame rules', () => {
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
  });

  it('sanitizes display names of path separators, control chars, and length', () => {
    expect(sanitizeFrameName('../../evil/name.png')).toBe('name.png');
    expect(sanitizeFrameName('C:\\temp\\my-frame.jpg')).toBe('my-frame.jpg');
    expect(sanitizeFrameName('bad\u0000\nname.png')).toBe('badname.png');
    expect(sanitizeFrameName('..')).toBe('..');
    expect(sanitizeFrameName('a'.repeat(100))).toHaveLength(80);
    expect(sanitizeFrameName('')).toBe('custom-frame');
    expect(sanitizeFrameName(42)).toBe('custom-frame');
  });

  it('parses PNG and JPEG header dimensions without decoding pixels', () => {
    expect(readImageDimensions(pngHeader(256, 128), 'image/png')).toEqual({
      width: 256,
      height: 128,
    });
    expect(readImageDimensions(jpegSof(128, 256), 'image/jpeg')).toEqual({
      width: 128,
      height: 256,
    });
    expect(readImageDimensions(PNG_BYTES, 'image/png')).toBeNull();
    expect(readImageDimensions(JPEG_BYTES, 'image/jpeg')).toBeNull();
    expect(readImageDimensions(new Uint8Array(24), 'image/png')).toBeNull();
  });

  it('validates decoded/header image dimensions and pixel limits', () => {
    expect(validateCustomFrameDimensions(64, 64).ok).toBe(true);
    expect(validateCustomFrameDimensions(4096, 4096).ok).toBe(true);
    expect(validateCustomFrameDimensions(4096, 4096)).toEqual({
      ok: true,
      dimensions: { width: 4096, height: 4096 },
    });
    expect(validateCustomFrameDimensions(63, 128).ok).toBe(false);
    expect(validateCustomFrameDimensions(4097, 100).ok).toBe(false);
    expect(validateCustomFrameDimensions(64.5, 64).ok).toBe(false);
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
