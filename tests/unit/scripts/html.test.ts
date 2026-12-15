import { describe, expect, it } from 'vite-plus/test';
import {
  collectElements,
  collectTags,
  metaContent,
  parseAttributes,
} from '../../../scripts/lib/html';

describe('order-independent HTML helpers', () => {
  it('parses attributes regardless of order, quoting style, or quoted > characters', () => {
    const parsed = parseAttributes(
      `content="a > b" http-equiv='Content-Security-Policy' data-flag disabled`,
    );
    expect(parsed.attrs['content']).toBe('a > b');
    expect(parsed.attrs['http-equiv']).toBe('Content-Security-Policy');
    expect(parsed.attrs.disabled).toBe('');
    expect(parsed.attrs['data-flag']).toBe('');
    expect(parsed.names).toEqual(['content', 'http-equiv', 'data-flag', 'disabled']);
  });

  it('collects tags with attributes in any order and ignores comments', () => {
    const html = `<!-- <meta name="description" content="ignored"> -->
      <META content="first" name="description">
      <meta content="second" name="description" />`;
    const metas = collectTags(html, 'meta');
    expect(metas).toHaveLength(2);
    expect(metas[0]?.attrs.content).toBe('first');
    expect(metaContent(metas, 'name', 'description')).toBe('first');
  });

  it('collects element bodies and tracks unclosed elements', () => {
    const html = `<script type="application/ld+json">{"a":"</b>"}</script><script src="x.js"></script><script>broken`;
    const scripts = collectElements(html, 'script');
    expect(scripts).toHaveLength(3);
    expect(scripts[0]?.body).toBe('{"a":"</b>"}');
    expect(scripts[0]?.closed).toBe(true);
    expect(scripts[1]?.body).toBe('');
    expect(scripts[2]?.closed).toBe(false);
  });

  it('handles self-closing tags and doctypes without throwing', () => {
    const html = `<!doctype html><html lang="km"><head><link rel="icon" href="x" /></head></html>`;
    expect(collectTags(html, 'html')[0]?.attrs.lang).toBe('km');
    expect(collectTags(html, 'link')[0]?.attrs.href).toBe('x');
    expect(collectTags(html, 'script')).toEqual([]);
  });
});
