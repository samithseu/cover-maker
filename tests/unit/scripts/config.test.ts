import { describe, expect, it } from 'vite-plus/test';
import { BUDGETS, BUDGET_LIST } from '../../../scripts/config/budgets';
import {
  MANIFEST_ICON_SPECS,
  OG_IMAGE_SPEC,
  PUBLIC_ASSET_FILES,
} from '../../../scripts/config/assets';
import {
  AUTHOR_NAME,
  AUTHOR_URL,
  CSP_CONTENT,
  CSP_DIRECTIVES,
  DEFAULT_SITE_URL,
  REFERRER_POLICY,
  SITE_DESCRIPTION,
} from '../../../scripts/config/site';

describe('shared tooling config', () => {
  it('defines the exact strict CSP tokens and strings', () => {
    expect(CSP_DIRECTIVES.map(([directive]) => directive)).toEqual([
      'default-src',
      'script-src',
      'style-src',
      'img-src',
      'font-src',
      'connect-src',
      'worker-src',
      'object-src',
      'base-uri',
      'form-action',
    ]);
    expect(CSP_CONTENT).toBe(
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
    );
    expect(CSP_CONTENT).not.toContain("'unsafe-inline'");
    expect(CSP_CONTENT).not.toContain("'unsafe-eval'");
    expect(DEFAULT_SITE_URL).toBe('https://samithseu.github.io/cover-maker/');
    expect(AUTHOR_NAME).toBe('Samith Seu');
    expect(AUTHOR_URL).toBe('https://samith.dev/');
    expect(REFERRER_POLICY).toBe('strict-origin-when-cross-origin');
    expect(SITE_DESCRIPTION.length).toBeGreaterThanOrEqual(80);
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });

  it('defines all byte budgets in one place', () => {
    expect(BUDGETS.initial.bytes).toBe(42 * 1024);
    expect(BUDGETS.compilerWorker.bytes).toBe(36 * 1024);
    expect(BUDGETS.rendererChunk.bytes).toBe(8 * 1024);
    expect(BUDGETS.serviceWorker.bytes).toBe(8 * 1024);
    expect(BUDGETS.ogImage.bytes).toBe(300 * 1024);
    expect(BUDGET_LIST).toHaveLength(5);
    expect(Object.isFrozen(BUDGETS)).toBe(true);
  });

  it('removes the stale icon-256 allowlist entry and keeps manifest/brand contracts', () => {
    expect(PUBLIC_ASSET_FILES).toEqual([
      'apple-touch-icon.png',
      'favicon-32.png',
      'icons/icon-192.png',
      'icons/icon-512.png',
      'icons/icon-maskable-512.png',
      'manifest.webmanifest',
      'og-image.png',
    ]);
    expect(PUBLIC_ASSET_FILES).not.toContain('icons/icon-256.png');
    expect(MANIFEST_ICON_SPECS.map((icon) => icon.src)).toEqual([
      'icons/icon-192.png',
      'icons/icon-512.png',
      'icons/icon-maskable-512.png',
    ]);
    expect(MANIFEST_ICON_SPECS.some((icon) => icon.purpose === 'maskable')).toBe(true);
    expect(OG_IMAGE_SPEC).toMatchObject({ width: 1200, height: 630 });
  });
});
