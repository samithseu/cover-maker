import type { FrameId } from '../../domain/cover/types';
import { getFrameAsset } from '../../shared/assets/frameAssets';
import { ensureCache } from './cache';
import { fetchCachedBytes, toWasmResponse } from './fetcher';
import {
  ASSET_SIZE_LIMITS,
  INTER_BOLD_FONT_URL,
  INTER_REGULAR_FONT_URL,
  KHMER_FONT_URL,
  getCompilerWasmUrl,
  getRendererWasmUrl,
} from './urls';

let fontBuffersPromise: Promise<Uint8Array[]> | undefined;

export function loadFontBuffers(): Promise<Uint8Array[]> {
  if (!fontBuffersPromise) {
    const pending = ensureCache().then(() =>
      Promise.all([
        fetchCachedBytes(KHMER_FONT_URL, ASSET_SIZE_LIMITS.font, 'font/ttf'),
        fetchCachedBytes(INTER_REGULAR_FONT_URL, ASSET_SIZE_LIMITS.font, 'font/ttf'),
        fetchCachedBytes(INTER_BOLD_FONT_URL, ASSET_SIZE_LIMITS.font, 'font/ttf'),
      ]),
    );
    fontBuffersPromise = pending;
    pending.catch(() => {
      if (fontBuffersPromise === pending) {
        fontBuffersPromise = undefined;
      }
    });
  }
  return fontBuffersPromise;
}

const frameBuffers = new Map<FrameId, Promise<Uint8Array>>();

export function loadFrameBuffer(frameId: FrameId): Promise<Uint8Array> {
  const asset = getFrameAsset(frameId);
  let pending = frameBuffers.get(frameId);
  if (!pending) {
    pending = ensureCache().then(() =>
      fetchCachedBytes(asset.url, ASSET_SIZE_LIMITS.frame, asset.mime),
    );
    frameBuffers.set(frameId, pending);
    pending.catch(() => {
      if (frameBuffers.get(frameId) === pending) {
        frameBuffers.delete(frameId);
      }
    });
  }
  return pending;
}

export async function loadCompilerWasm(): Promise<Response> {
  const bytes = await fetchCachedBytes(
    getCompilerWasmUrl(),
    ASSET_SIZE_LIMITS.wasm,
    'application/wasm',
  );
  return toWasmResponse(bytes);
}

export async function loadRendererWasm(): Promise<Response> {
  const bytes = await fetchCachedBytes(
    getRendererWasmUrl(),
    ASSET_SIZE_LIMITS.wasm,
    'application/wasm',
  );
  return toWasmResponse(bytes);
}
