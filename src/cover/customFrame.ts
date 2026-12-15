import { FRAME_MAX_BYTES } from './frames';
import type { CustomFrameAsset, CustomFrameMime } from './types';

export const CUSTOM_FRAME_LIMITS = Object.freeze({
  maxBytes: FRAME_MAX_BYTES,
  minDimension: 64,
  maxDimension: 4096,
  maxPixels: 16_777_216,
  nameMax: 80,
  mimes: Object.freeze(['image/png', 'image/jpeg'] as const),
});

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;

export type CustomFrameReadResult =
  | { ok: true; asset: CustomFrameAsset }
  | { ok: false; error: string };

const FRAME_ID_PATTERN = /^[a-f0-9-]{36}$/i;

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

export async function readCustomFrameFile(file: File): Promise<CustomFrameReadResult> {
  try {
    if (!file || typeof file !== 'object') {
      return { ok: false, error: 'សូមជ្រើសរើសរូបភាពស៊ុម' };
    }
    if (typeof file.size === 'number' && file.size > CUSTOM_FRAME_LIMITS.maxBytes) {
      return { ok: false, error: 'រូបភាពស៊ុមមានទំហំធំពេក (អតិបរមា 2 MiB)' };
    }
    if (typeof file.size === 'number' && file.size <= 0) {
      return { ok: false, error: 'ឯកសារស៊ុមទទេ ឬមិនត្រឹមត្រូវ' };
    }
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.byteLength < 1 || bytes.byteLength > CUSTOM_FRAME_LIMITS.maxBytes) {
      return { ok: false, error: 'រូបភាពស៊ុមមានទំហំធំពេក (អតិបរមា 2 MiB)' };
    }
    const sniffed = sniffImageMime(bytes);
    if (!sniffed) {
      return { ok: false, error: 'គាំទ្រតែរូបភាព PNG ឬ JPEG ប៉ុណ្ណោះ' };
    }
    if (typeof file.type === 'string' && file.type.length > 0 && file.type !== sniffed) {
      return { ok: false, error: 'ប្រភេទឯកសារមិនត្រូវគ្នានឹងរូបភាព PNG ឬ JPEG ទេ' };
    }
    if (typeof globalThis.createImageBitmap !== 'function') {
      return { ok: false, error: 'កម្មវិធីរុករកមិនគាំទ្រការពិនិត្យរូបភាពស៊ុមទេ' };
    }
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await globalThis.createImageBitmap(new Blob([bytes], { type: sniffed }));
      const width = bitmap.width;
      const height = bitmap.height;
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
      const asset: CustomFrameAsset = {
        id: globalThis.crypto.randomUUID(),
        name: sanitizeFrameName(file.name),
        mime: sniffed,
        bytes,
        width,
        height,
        sizeBytes: bytes.byteLength,
      };
      if (!validateCustomFrameMeta(asset)) {
        return { ok: false, error: 'រូបភាពស៊ុមមិនត្រឹមត្រូវ' };
      }
      return { ok: true, asset };
    } catch {
      return { ok: false, error: 'មិនអាចអានរូបភាពស៊ុមបានទេ សូមពិនិត្យថាឯកសារមិនខូច' };
    } finally {
      bitmap?.close();
    }
  } catch {
    return { ok: false, error: 'មិនអាចអានឯកសារស៊ុមបានទេ' };
  }
}
