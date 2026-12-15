import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CUSTOM_FRAME_LIMITS } from '../../../../src/domain/cover/limits';
import { validateCustomFrameMeta } from '../../../../src/domain/cover/customFrame';
import { readCustomFrameFile } from '../../../../src/features/cover/services/customFrameReader';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function pngHeaderBytes(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

function mockBitmap(width: number, height: number) {
  const close = vi.fn();
  const createImageBitmap = vi.fn(async () => ({ width, height, close }));
  vi.stubGlobal('createImageBitmap', createImageBitmap);
  return { close, createImageBitmap };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('browser custom frame reader', () => {
  it('accepts valid PNG and JPEG files, closes decoded bitmaps, and keeps metadata valid', async () => {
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

  it('rejects oversized header dimensions before decoding image pixels', async () => {
    const { createImageBitmap } = mockBitmap(256, 256);
    const oversized = new File([pngHeaderBytes(5000, 100)], 'huge.png', { type: 'image/png' });
    const result = await readCustomFrameFile(oversized);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('64');
    expect(createImageBitmap).not.toHaveBeenCalled();

    const tooSmall = new File([pngHeaderBytes(32, 32)], 'small.png', { type: 'image/png' });
    const smallResult = await readCustomFrameFile(tooSmall);
    expect(smallResult.ok).toBe(false);
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('falls back to post-decode dimension validation for unusual/truncated headers', async () => {
    const { close, createImageBitmap } = mockBitmap(63, 128);
    const truncated = new File([PNG_BYTES], 'small.png', { type: 'image/png' });
    const result = await readCustomFrameFile(truncated);
    expect(result.ok).toBe(false);
    expect(createImageBitmap).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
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

  it('rejects corrupt images and dimension limits while closing bitmaps', async () => {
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

    const { close } = mockBitmap(4096, 4096);
    const maxPixelsFile = new File([PNG_BYTES], 'max.png', { type: 'image/png' });
    const maxPixelsResult = await readCustomFrameFile(maxPixelsFile);
    expect(maxPixelsResult.ok).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);

    const large = mockBitmap(4097, 100);
    const tooLarge = new File([PNG_BYTES], 'large.png', { type: 'image/png' });
    expect((await readCustomFrameFile(tooLarge)).ok).toBe(false);
    expect(large.close).toHaveBeenCalledTimes(1);
  });
});
