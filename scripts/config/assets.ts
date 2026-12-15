import { BUDGETS } from './budgets';

export const BRAND_LOGO_SOURCE = 'src/assets/cover-maker-logo.png';
export const BRAND_KHMER_FONT = 'fonts/KHMMOOL1.ttf';

export interface BrandIconSpec {
  readonly outputPath: string;
  readonly width: number;
  readonly height: number;
  readonly logoPaddingPercent: number;
}

export const BRAND_HEADER_ICON_SPEC: BrandIconSpec = Object.freeze({
  outputPath: 'src/assets/cover-maker-logo-header.png',
  width: 128,
  height: 128,
  logoPaddingPercent: 6,
});

export const BRAND_ICON_SPECS: readonly BrandIconSpec[] = Object.freeze([
  Object.freeze({
    outputPath: 'public/favicon-32.png',
    width: 32,
    height: 32,
    logoPaddingPercent: 4,
  }),
  Object.freeze({
    outputPath: 'public/apple-touch-icon.png',
    width: 180,
    height: 180,
    logoPaddingPercent: 10,
  }),
  Object.freeze({
    outputPath: 'public/icons/icon-192.png',
    width: 192,
    height: 192,
    logoPaddingPercent: 8,
  }),
  Object.freeze({
    outputPath: 'public/icons/icon-512.png',
    width: 512,
    height: 512,
    logoPaddingPercent: 8,
  }),
  Object.freeze({
    outputPath: 'public/icons/icon-maskable-512.png',
    width: 512,
    height: 512,
    logoPaddingPercent: 22,
  }),
]);

export const OG_IMAGE_SPEC = Object.freeze({
  outputPath: 'public/og-image.png',
  width: 1200,
  height: 630,
  maxBytes: BUDGETS.ogImage.bytes,
});

export interface PngCheckSpec {
  readonly distPath: string;
  readonly width: number;
  readonly height: number;
  readonly maxBytes?: number;
}

export const DIST_PNG_SPECS: readonly PngCheckSpec[] = Object.freeze([
  Object.freeze({
    distPath: 'og-image.png',
    width: OG_IMAGE_SPEC.width,
    height: OG_IMAGE_SPEC.height,
    maxBytes: OG_IMAGE_SPEC.maxBytes,
  }),
  Object.freeze({ distPath: 'favicon-32.png', width: 32, height: 32 }),
  Object.freeze({ distPath: 'apple-touch-icon.png', width: 180, height: 180 }),
  Object.freeze({ distPath: 'icons/icon-192.png', width: 192, height: 192 }),
  Object.freeze({ distPath: 'icons/icon-512.png', width: 512, height: 512 }),
  Object.freeze({ distPath: 'icons/icon-maskable-512.png', width: 512, height: 512 }),
]);

export const PUBLIC_ASSET_FILES = Object.freeze([
  'apple-touch-icon.png',
  'favicon-32.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'manifest.webmanifest',
  'og-image.png',
]);

export const MANIFEST_FILENAME = 'manifest.webmanifest';
export const MANIFEST_NAME = 'Cover Maker';
export const MANIFEST_LANG = 'km';
export const MANIFEST_START_URL = './';
export const MANIFEST_SCOPE = './';
export const MANIFEST_DISPLAY = 'standalone';

export interface ManifestIconSpec {
  readonly src: string;
  readonly sizes: string;
  readonly type: string;
  readonly purpose: string;
  readonly width: number;
  readonly height: number;
}

export const MANIFEST_ICON_SPECS: readonly ManifestIconSpec[] = Object.freeze([
  Object.freeze({
    src: 'icons/icon-192.png',
    sizes: '192x192',
    type: 'image/png',
    purpose: 'any',
    width: 192,
    height: 192,
  }),
  Object.freeze({
    src: 'icons/icon-512.png',
    sizes: '512x512',
    type: 'image/png',
    purpose: 'any',
    width: 512,
    height: 512,
  }),
  Object.freeze({
    src: 'icons/icon-maskable-512.png',
    sizes: '512x512',
    type: 'image/png',
    purpose: 'maskable',
    width: 512,
    height: 512,
  }),
]);
