import compilerWasmUrl from '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm?url';
import rendererWasmUrl from '@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm?url';
import khmerFontUrl from '../../../fonts/KHMMOOL1.ttf?url';
import interRegularUrl from '../../../fonts/inter-regular.ttf?url';
import interBoldUrl from '../../../fonts/inter-bold.ttf?url';
import { FRAME_MAX_BYTES } from '../../domain/cover/limits';
import { FRAME_MANIFEST } from '../../shared/assets/frameAssets';

export const ASSET_SIZE_LIMITS = {
  wasm: 40 * 1024 * 1024,
  font: 5 * 1024 * 1024,
  frame: FRAME_MAX_BYTES,
} as const;

export const KHMER_FONT_URL = khmerFontUrl;
export const INTER_REGULAR_FONT_URL = interRegularUrl;
export const INTER_BOLD_FONT_URL = interBoldUrl;

export function resolveAssetUrl(url: string): string {
  return new URL(url, import.meta.url).href;
}

export function getCompilerWasmUrl(): string {
  return resolveAssetUrl(compilerWasmUrl);
}

export function getRendererWasmUrl(): string {
  return resolveAssetUrl(rendererWasmUrl);
}

export function getCurrentAssetUrls(): Set<string> {
  return new Set([
    resolveAssetUrl(compilerWasmUrl),
    resolveAssetUrl(rendererWasmUrl),
    resolveAssetUrl(khmerFontUrl),
    resolveAssetUrl(interRegularUrl),
    resolveAssetUrl(interBoldUrl),
    ...FRAME_MANIFEST.map((entry) => resolveAssetUrl(entry.url)),
  ]);
}
