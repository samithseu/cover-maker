export interface PngInfo {
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const IHDR = [0x49, 0x48, 0x44, 0x52] as const;

export function isPngSignature(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= PNG_SIGNATURE.length &&
    PNG_SIGNATURE.every((value, index) => bytes[index] === value)
  );
}

export function parsePng(bytes: Uint8Array): PngInfo {
  if (bytes.byteLength < 24 || !isPngSignature(bytes)) {
    throw new Error('not a PNG file');
  }
  if (!IHDR.every((value, index) => bytes[12 + index] === value)) {
    throw new Error('missing PNG IHDR chunk');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width === 0 || height === 0) {
    throw new Error('invalid PNG dimensions');
  }
  return { width, height, bytes: bytes.byteLength };
}
