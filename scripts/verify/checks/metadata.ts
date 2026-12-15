import {
  APP_TITLE_KHMER,
  AUTHOR_NAME,
  AUTHOR_URL,
  OG_LOCALE,
  ROBOTS_META,
  SITE_NAME,
  THEME_COLORS,
} from '../../config/site';
import { collectElements, collectTags, metaContent } from '../../lib/html';
import type { DistCheckContext } from './context';

const URL_ATTRIBUTES = ['href', 'src', 'action', 'formaction', 'xlink:href', 'poster', 'data'];

function isJavascriptUrl(value: string): boolean {
  let compact = '';
  for (const character of value) {
    if (character.charCodeAt(0) > 0x20) {
      compact += character;
    }
  }
  const lower = compact.toLowerCase();
  return lower.startsWith('javascript:') || lower.startsWith('vbscript:');
}

function isExternalUrl(value: string): boolean {
  return /^(?:https?:)?\/\//i.test(value.trim());
}

export function runMetadataChecks(context: DistCheckContext): void {
  if (context.indexHtml === null) {
    return;
  }
  const html = context.indexHtml;
  const allTags = collectTags(html);
  const metas = collectTags(html, 'meta');
  const links = collectTags(html, 'link');

  const htmlTags = collectTags(html, 'html');
  if (htmlTags.length !== 1 || htmlTags[0]?.attrs.lang !== 'km') {
    context.fail('Missing <html lang="km">');
  }
  const title = collectElements(html, 'title')[0]?.body.trim() ?? '';
  if (title.length < 30 || title.length > 70) {
    context.fail(`Title length ${title.length} is outside 30-70 characters`);
  }
  if (!title.includes(APP_TITLE_KHMER) || !title.includes(SITE_NAME)) {
    context.fail('Title must include the Khmer tool name and Cover Maker');
  }
  const description = metaContent(metas, 'name', 'description') ?? '';
  if (description.length < 80 || description.length > 160) {
    context.fail(`Meta description length ${description.length} is outside 80-160 characters`);
  }
  if (metaContent(metas, 'name', 'author') !== AUTHOR_NAME) {
    context.fail('Missing or incorrect author meta tag');
  }
  if (metaContent(metas, 'name', 'robots') !== ROBOTS_META) {
    context.fail('Missing robots meta tag');
  }
  if (metaContent(metas, 'name', 'application-name') !== SITE_NAME) {
    context.fail('Missing application-name meta tag');
  }
  if (metaContent(metas, 'name', 'color-scheme') !== 'light dark') {
    context.fail('Missing color-scheme meta tag');
  }
  const themeColors = metas.filter((meta) => meta.attrs.name === 'theme-color');
  const themeMedia = themeColors.map((meta) => meta.attrs.media ?? '').sort();
  const expectedThemeMedia = THEME_COLORS.map((entry) => entry.media).sort();
  if (
    themeColors.length !== THEME_COLORS.length ||
    themeColors.some((meta) => !/^#[0-9a-f]{6}$/i.test(meta.attrs.content ?? '')) ||
    themeMedia.some((media, index) => media !== expectedThemeMedia[index])
  ) {
    context.fail('Expected two light/dark theme-color meta tags with hex colors');
  }
  if (metaContent(metas, 'property', 'og:type') !== 'website') {
    context.fail('Missing og:type meta tag');
  }
  if (metaContent(metas, 'property', 'og:site_name') !== SITE_NAME) {
    context.fail('Missing og:site_name meta tag');
  }
  if (metaContent(metas, 'property', 'og:title') !== title) {
    context.fail('og:title must match the document title');
  }
  if (metaContent(metas, 'property', 'og:description') !== description) {
    context.fail('og:description must match the meta description');
  }
  if (metaContent(metas, 'property', 'og:locale') !== OG_LOCALE) {
    context.fail('Missing og:locale meta tag');
  }
  if (metaContent(metas, 'property', 'og:url') !== context.siteUrl) {
    context.fail(`og:url mismatch: expected ${context.siteUrl}`);
  }
  if (metaContent(metas, 'property', 'og:image') !== context.ogImageUrl) {
    context.fail(`og:image mismatch: expected ${context.ogImageUrl}`);
  }
  if (metaContent(metas, 'property', 'og:image:secure_url') !== context.ogImageUrl) {
    context.fail(`og:image:secure_url mismatch: expected ${context.ogImageUrl}`);
  }
  if (metaContent(metas, 'property', 'og:image:type') !== 'image/png') {
    context.fail('Missing og:image:type image/png');
  }
  if (metaContent(metas, 'property', 'og:image:width') !== '1200') {
    context.fail('Missing og:image:width 1200');
  }
  if (metaContent(metas, 'property', 'og:image:height') !== '630') {
    context.fail('Missing og:image:height 630');
  }
  if (!metaContent(metas, 'property', 'og:image:alt')) {
    context.fail('Missing og:image:alt');
  }
  if (metaContent(metas, 'name', 'twitter:card') !== 'summary_large_image') {
    context.fail('Missing twitter:card summary_large_image');
  }
  if (metaContent(metas, 'name', 'twitter:title') !== title) {
    context.fail('twitter:title must match the document title');
  }
  if (metaContent(metas, 'name', 'twitter:description') !== description) {
    context.fail('twitter:description must match the meta description');
  }
  if (metaContent(metas, 'name', 'twitter:image') !== context.ogImageUrl) {
    context.fail(`twitter:image mismatch: expected ${context.ogImageUrl}`);
  }
  if (!metaContent(metas, 'name', 'twitter:image:alt')) {
    context.fail('Missing twitter:image:alt');
  }
  const canonicalLinks = links.filter((link) =>
    (link.attrs.rel ?? '').toLowerCase().split(/\s+/).includes('canonical'),
  );
  if (canonicalLinks.length !== 1) {
    context.fail(`Expected exactly one canonical link, found ${canonicalLinks.length}`);
  } else if (canonicalLinks[0]?.attrs.href !== context.siteUrl) {
    context.fail(`Canonical URL mismatch: expected ${context.siteUrl}`);
  }
  const authorLinks = links.filter((link) =>
    (link.attrs.rel ?? '').toLowerCase().split(/\s+/).includes('author'),
  );
  if (authorLinks.length !== 1 || authorLinks[0]?.attrs.href !== AUTHOR_URL) {
    context.fail(`Expected link rel="author" href="${AUTHOR_URL}"`);
  }
  const noscriptElements = collectElements(html, 'noscript');
  if (
    noscriptElements.length === 0 ||
    !noscriptElements.some((element) => element.body.includes(APP_TITLE_KHMER))
  ) {
    context.fail('Missing crawlable <noscript> fallback heading');
  }
  if (noscriptElements.some((element) => /samith\.dev|Samith Seu/i.test(element.body))) {
    context.fail('Author name/link must stay in metadata only, not in the <noscript> UI fallback');
  }

  if (collectTags(html, 'style').length > 0) {
    context.fail('dist/index.html contains an inline <style>');
  }
  for (const tag of allTags) {
    if (tag.attrNames.includes('style')) {
      context.fail('dist/index.html contains an inline style attribute');
    }
    for (const name of tag.attrNames) {
      if (/^on[a-z]/i.test(name)) {
        context.fail(`dist/index.html contains an inline event handler attribute: ${name}`);
      }
    }
    for (const name of URL_ATTRIBUTES) {
      const value = tag.attrs[name];
      if (value !== undefined && isJavascriptUrl(value)) {
        context.fail(`dist/index.html contains a javascript: URL in <${tag.name} ${name}>`);
      }
    }
    if (tag.name === 'form') {
      const action = tag.attrs.action;
      if (action !== undefined && (isExternalUrl(action) || isJavascriptUrl(action))) {
        context.fail(`External form action found in dist/index.html: ${action}`);
      }
    }
    const formAction = tag.attrs.formaction;
    if (formAction !== undefined && (isExternalUrl(formAction) || isJavascriptUrl(formAction))) {
      context.fail(`External form action found in dist/index.html: ${formAction}`);
    }
  }

  const refreshMeta = metas.find(
    (meta) => (meta.attrs['http-equiv'] ?? '').toLowerCase() === 'refresh',
  );
  if (refreshMeta) {
    context.fail('dist/index.html contains a meta refresh tag');
  }

  for (const anchor of collectTags(html, 'a')) {
    const href = anchor.attrs.href ?? '';
    if (isExternalUrl(href)) {
      context.fail(`Unexpected external anchor URL: ${href}`);
    }
  }

  const scripts = collectElements(html, 'script');
  let jsonLdCount = 0;
  for (const element of scripts) {
    if (element.tag.attrNames.includes('src')) {
      continue;
    }
    if (!element.closed || element.tag.raw.endsWith('/>')) {
      context.fail('dist/index.html contains a malformed or self-closing <script>');
      continue;
    }
    const type = (element.tag.attrs.type ?? '').toLowerCase();
    if (type !== 'application/ld+json') {
      context.fail('dist/index.html contains an inline executable <script>');
      continue;
    }
    jsonLdCount += 1;
    if (jsonLdCount > 1) {
      context.fail('dist/index.html contains more than one JSON-LD block');
    }
    if (element.body.includes('</script')) {
      context.fail('JSON-LD block contains an unescaped closing script sequence');
    }
    try {
      const data = JSON.parse(element.body) as Record<string, unknown>;
      if (data['@context'] !== 'https://schema.org' || data['@type'] !== 'WebApplication') {
        context.fail('JSON-LD must describe a schema.org WebApplication');
      }
      if (data.url !== context.siteUrl) {
        context.fail(`JSON-LD url mismatch: expected ${context.siteUrl}`);
      }
      if (data.image !== context.ogImageUrl) {
        context.fail(`JSON-LD image mismatch: expected ${context.ogImageUrl}`);
      }
      const author = data.author as Record<string, unknown> | null | undefined;
      if (!author || typeof author !== 'object') {
        context.fail('JSON-LD missing author');
      } else if (author.name !== AUTHOR_NAME || author.url !== AUTHOR_URL) {
        context.fail(`JSON-LD author must be ${AUTHOR_NAME} at ${AUTHOR_URL}`);
      }
      const creator = data.creator as Record<string, unknown> | null | undefined;
      if (!creator || typeof creator !== 'object') {
        context.fail('JSON-LD missing creator');
      } else if (creator.name !== AUTHOR_NAME || creator.url !== AUTHOR_URL) {
        context.fail(`JSON-LD creator must be ${AUTHOR_NAME} at ${AUTHOR_URL}`);
      }
      const offers = data.offers as Record<string, unknown> | undefined;
      if (!offers || offers.price !== '0') {
        context.fail('JSON-LD offers must declare a free application');
      }
    } catch {
      context.fail('JSON-LD block is not valid JSON');
    }
  }
  if (jsonLdCount !== 1) {
    context.fail(`Expected exactly one JSON-LD block, found ${jsonLdCount}`);
  }
}
