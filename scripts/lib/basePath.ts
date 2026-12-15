export const DEFAULT_BASE_PATH = '/cover-maker/';

export function normalizeBasePath(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export function resolveBasePath(raw: string | undefined = process.env.VITE_BASE_PATH): string {
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_BASE_PATH;
  }
  return normalizeBasePath(raw);
}
