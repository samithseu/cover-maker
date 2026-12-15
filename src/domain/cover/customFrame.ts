import { CUSTOM_FRAME_LIMITS } from './limits';
import type { CustomFrameAsset, CustomFrameMime } from './types';

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;
const PNG_IHDR = [0x49, 0x48, 0x44, 0x52] as const;

const FRAME_ID_PATTERN = /^[a-f0-9-]{36}$/i;

export interface ImageDimensions {
  readonly width: number;
  readonly height: number;
}

export type DimensionCheckResult =
  | { ok: true; dimensions: ImageDimensions }
  | { ok: false; error: string };

export function sniffImageMime(bytes: Uint8Array): CustomFrameMime | null {
  if (
    bytes.byteLength >= PNG_MAGIC.length &&
    PNG_MAGIC.every((value, index) => bytes[index] === value)
  ) {
    return 'image/png';
  }
  if (
    bytes.byteLength >= JPEG_MAGIC.length &&
    JPEG_MAGIC.every((value, index) => bytes[index] === value)
  ) {
    return 'image/jpeg';
  }
  return null;
}

export function sanitizeFrameName(name: unknown): string {
  if (typeof name !== 'string') {
    return 'custom-frame';
  }
  const segments = name.split(/[/\\]+/).filter((segment) => segment.length > 0);
  const base = segments[segments.length - 1] ?? '';
  const cleaned = Array.from(base)
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code >= 0x20 && code !== 0x7f;
    })
    .join('')
    .trim();
  const truncated = cleaned.slice(0, CUSTOM_FRAME_LIMITS.nameMax);
  return truncated.length > 0 ? truncated : 'custom-frame';
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) * 0x1000000 +
      ((bytes[offset + 1] ?? 0) << 16) +
      ((bytes[offset + 2] ?? 0) << 8) +
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function readPngDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.byteLength < 24 || sniffImageMime(bytes) !== 'image/png') {
    return null;
  }
  if (!PNG_IHDR.every((value, index) => bytes[12 + index] === value)) {
    return null;
  }
  const width = readUint32BE(bytes, 16);
  const height = readUint32BE(bytes, 20);
  if (width < 1 || height < 1) {
    return null;
  }
  return { width, height };
}

function isJpegStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

function readJpegDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.byteLength < 4 || sniffImageMime(bytes) !== 'image/jpeg') {
    return null;
  }
  let offset = 2;
  while (offset + 1 < bytes.byteLength) {
    if (bytes[offset] !== 0xff) {
      return null;
    }
    while (offset < bytes.byteLength && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.byteLength) {
      return null;
    }
    const marker = bytes[offset] ?? 0;
    offset += 1;
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      if (marker === 0xd9) {
        return null;
      }
      continue;
    }
    if (marker === 0xda || offset + 2 > bytes.byteLength) {
      return null;
    }
    const segmentLength = readUint16BE(bytes, offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.byteLength) {
      return null;
    }
    if (isJpegStartOfFrame(marker)) {
      if (segmentLength < 7) {
        return null;
      }
      const height = readUint16BE(bytes, offset + 3);
      const width = readUint16BE(bytes, offset + 5);
      if (width < 1 || height < 1) {
        return null;
      }
      return { width, height };
    }
    offset += segmentLength;
  }
  return null;
}

/**
 * Read PNG/JPEG dimensions from headers without decoding image pixels. Returns
 * null for unusual or truncated variants so callers can fall back to decoding.
 */
export function readImageDimensions(
  bytes: Uint8Array,
  mime: CustomFrameMime,
): ImageDimensions | null {
  if (mime === 'image/png') {
    return readPngDimensions(bytes);
  }
  if (mime === 'image/jpeg') {
    return readJpegDimensions(bytes);
  }
  return null;
}

export function validateCustomFrameDimensions(width: number, height: number): DimensionCheckResult {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < CUSTOM_FRAME_LIMITS.minDimension ||
    height < CUSTOM_FRAME_LIMITS.minDimension ||
    width > CUSTOM_FRAME_LIMITS.maxDimension ||
    height > CUSTOM_FRAME_LIMITS.maxDimension
  ) {
    return {
      ok: false,
      error: 'វិមាត្ររូបភាពស៊ុមត្រូវតែចន្លោះ 64 ទៅ 4096 ភីកសែល',
    };
  }
  if (width * height > CUSTOM_FRAME_LIMITS.maxPixels) {
    return { ok: false, error: 'ចំនួនភីកសែលរូបភាពស៊ុមលើសកំណត់ (អតិបរមា 16MP)' };
  }
  return { ok: true, dimensions: { width, height } };
}

export function validateCustomFrameMeta(value: unknown): value is CustomFrameAsset {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Partial<CustomFrameAsset>;
  if (typeof candidate.id !== 'string' || !FRAME_ID_PATTERN.test(candidate.id)) {
    return false;
  }
  if (
    typeof candidate.name !== 'string' ||
    candidate.name.length === 0 ||
    candidate.name.length > CUSTOM_FRAME_LIMITS.nameMax ||
    candidate.name !== sanitizeFrameName(candidate.name)
  ) {
    return false;
  }
  if (candidate.mime !== 'image/png' && candidate.mime !== 'image/jpeg') {
    return false;
  }
  if (!(candidate.bytes instanceof Uint8Array)) {
    return false;
  }
  const byteLength = candidate.bytes.byteLength;
  if (byteLength < 1 || byteLength > CUSTOM_FRAME_LIMITS.maxBytes) {
    return false;
  }
  if (candidate.sizeBytes !== byteLength) {
    return false;
  }
  if (sniffImageMime(candidate.bytes) !== candidate.mime) {
    return false;
  }
  if (
    !isIntegerInRange(
      candidate.width,
      CUSTOM_FRAME_LIMITS.minDimension,
      CUSTOM_FRAME_LIMITS.maxDimension,
    ) ||
    !isIntegerInRange(
      candidate.height,
      CUSTOM_FRAME_LIMITS.minDimension,
      CUSTOM_FRAME_LIMITS.maxDimension,
    )
  ) {
    return false;
  }
  if (candidate.width * candidate.height > CUSTOM_FRAME_LIMITS.maxPixels) {
    return false;
  }
  return true;
}
