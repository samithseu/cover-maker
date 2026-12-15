import { defineConfig, lazyPlugins } from 'vite-plus';
import vue from '@vitejs/plugin-vue';

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function productionMetaPlugin() {
  return {
    name: 'cover-maker-production-meta',
    apply: 'build' as const,
    transformIndexHtml(html: string) {
      const meta = [
        `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
        '<meta name="referrer" content="strict-origin-when-cross-origin" />',
      ].join('\n    ');
      return html.replace('</head>', `    ${meta}\n  </head>`);
    },
  };
}

const ignoredPaths = [
  'dist/**',
  'node_modules/**',
  'graphify-out/**',
  'playwright-report/**',
  'test-results/**',
  'fonts/**',
  'img/**',
  '**/*.png',
  '**/*.jpg',
  '**/*.ttf',
  '**/*.wasm',
];

export default defineConfig({
  fmt: {
    singleQuote: true,
    ignorePatterns: ignoredPaths,
  },
  lint: {
    plugins: ['eslint', 'typescript', 'vue', 'oxc'],
    categories: {
      correctness: 'error',
    },
    env: {
      builtin: true,
    },
    ignorePatterns: [...ignoredPaths, 'vue.js', 'script.js', 'style.css'],
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'typescript/no-explicit-any': 'error',
      'vite-plus/prefer-vite-plus-imports': 'error',
    },
    overrides: [
      {
        files: ['src/**/*.{ts,vue}'],
        env: {
          browser: true,
        },
      },
      {
        files: ['vite.config.ts', 'playwright.config.ts', 'scripts/**/*.ts', 'tests/**/*.ts'],
        env: {
          node: true,
        },
      },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [
      {
        name: 'vite-plus',
        specifier: 'vite-plus/oxlint-plugin',
      },
    ],
  },
  base: process.env.VITE_BASE_PATH ?? '/cover-maker/',
  plugins: lazyPlugins(() => [vue(), productionMetaPlugin()]),
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
});
