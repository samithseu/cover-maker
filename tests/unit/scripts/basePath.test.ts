import { describe, expect, it } from 'vite-plus/test';
import {
  DEFAULT_BASE_PATH,
  normalizeBasePath,
  resolveBasePath,
} from '../../../scripts/lib/basePath';
import { resolveSiteUrl } from '../../../scripts/lib/siteUrl';

describe('base path helpers', () => {
  it('normalizes root, absolute, and relative base paths consistently', () => {
    expect(normalizeBasePath(undefined)).toBe('/');
    expect(normalizeBasePath('')).toBe('/');
    expect(normalizeBasePath('   ')).toBe('/');
    expect(normalizeBasePath('/')).toBe('/');
    expect(normalizeBasePath('/cover-maker')).toBe('/cover-maker/');
    expect(normalizeBasePath('/cover-maker/')).toBe('/cover-maker/');
    expect(normalizeBasePath('cover-maker')).toBe('/cover-maker/');
    expect(normalizeBasePath(' cover-maker/ ')).toBe('/cover-maker/');
  });

  it('resolves env values with the documented default', () => {
    expect(DEFAULT_BASE_PATH).toBe('/cover-maker/');
    expect(resolveBasePath(undefined)).toBe('/cover-maker/');
    expect(resolveBasePath('')).toBe('/cover-maker/');
    expect(resolveBasePath('  ')).toBe('/cover-maker/');
    expect(resolveBasePath('/')).toBe('/');
    expect(resolveBasePath('/custom')).toBe('/custom/');
    expect(resolveBasePath('custom')).toBe('/custom/');
  });
});

describe('site URL helpers', () => {
  it('trims, validates, normalizes, and strips query/hash', () => {
    expect(resolveSiteUrl()).toBe('https://samithseu.github.io/cover-maker/');
    expect(resolveSiteUrl(' https://example.com ')).toBe('https://example.com/');
    expect(resolveSiteUrl('https://example.com/path?x=1#hash')).toBe('https://example.com/path/');
    expect(resolveSiteUrl('http://localhost:3000/')).toBe('http://localhost:3000/');
  });

  it('rejects malformed and non-http(s) URLs', () => {
    expect(() => resolveSiteUrl('not a url')).toThrow('Invalid VITE_SITE_URL');
    expect(() => resolveSiteUrl('ftp://example.com')).toThrow('must use http or https');
  });
});
