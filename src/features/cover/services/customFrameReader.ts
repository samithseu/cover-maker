import {
  readImageDimensions,
  sanitizeFrameName,
  sniffImageMime,
  validateCustomFrameDimensions,
  validateCustomFrameMeta,
} from '../../../domain/cover/customFrame';
import { CUSTOM_FRAME_LIMITS } from '../../../domain/cover/limits';
import type { CustomFrameAsset } from '../../../domain/cover/types';

export type CustomFrameReadResult =
  | { ok: true; asset: CustomFrameAsset }
  | { ok: false; error: string };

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
    const headerDimensions = readImageDimensions(bytes, sniffed);
    if (headerDimensions) {
      const dimensionCheck = validateCustomFrameDimensions(
        headerDimensions.width,
        headerDimensions.height,
      );
      if (!dimensionCheck.ok) {
        return { ok: false, error: dimensionCheck.error };
      }
    }
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await globalThis.createImageBitmap(new Blob([bytes], { type: sniffed }));
      const dimensionCheck = validateCustomFrameDimensions(bitmap.width, bitmap.height);
      if (!dimensionCheck.ok) {
        return { ok: false, error: dimensionCheck.error };
      }
      const asset: CustomFrameAsset = {
        id: globalThis.crypto.randomUUID(),
        name: sanitizeFrameName(file.name),
        mime: sniffed,
        bytes,
        width: bitmap.width,
        height: bitmap.height,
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
