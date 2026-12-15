export const CSP_DIRECTIVES = Object.freeze([
  ['default-src', Object.freeze(["'self'"])],
  ['script-src', Object.freeze(["'self'", "'wasm-unsafe-eval'"])],
  ['style-src', Object.freeze(["'self'"])],
  ['img-src', Object.freeze(["'self'", 'blob:'])],
  ['font-src', Object.freeze(["'self'"])],
  ['connect-src', Object.freeze(["'self'"])],
  ['worker-src', Object.freeze(["'self'"])],
  ['object-src', Object.freeze(["'none'"])],
  ['base-uri', Object.freeze(["'self'"])],
  ['form-action', Object.freeze(["'self'"])],
] as const);

export const CSP_CONTENT = CSP_DIRECTIVES.map(
  ([directive, tokens]) => `${directive} ${tokens.join(' ')}`,
).join('; ');

export const DEFAULT_SITE_URL = 'https://samithseu.github.io/cover-maker/';
export const SITE_NAME = 'Cover Maker';
export const APP_TITLE_KHMER = 'កម្មវិធីធ្វើក្របសៀវភៅសរសេរ';
export const SITE_DESCRIPTION =
  'បង្កើតក្របសៀវភៅសរសេរជាភាសាខ្មែរ (A5, A4, B5, Letter) ជាមួយស៊ុមផ្ទាល់ខ្លួន និងទាញយក PDF ដោយឥតគិតថ្លៃ ក្នុងកម្មវិធីរុករករបស់អ្នក។';
export const AUTHOR_NAME = 'Samith Seu';
export const AUTHOR_URL = 'https://samith.dev/';
export const REFERRER_POLICY = 'strict-origin-when-cross-origin';
export const ROBOTS_META = 'index,follow,max-image-preview:large';
export const OG_LOCALE = 'km_KH';
export const THEME_COLORS = Object.freeze([
  { media: '(prefers-color-scheme: light)', content: '#f3f4f6' },
  { media: '(prefers-color-scheme: dark)', content: '#0b1220' },
] as const);
