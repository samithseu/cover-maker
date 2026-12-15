import { DEFAULT_SITE_URL } from '../config/site';

export function resolveSiteUrl(raw?: string): string {
  const value = (raw ?? DEFAULT_SITE_URL).trim();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid VITE_SITE_URL: ${value}`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`VITE_SITE_URL must use http or https: ${value}`);
  }
  url.search = '';
  url.hash = '';
  const href = url.href;
  return href.endsWith('/') ? href : `${href}/`;
}
