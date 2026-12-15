import { defineConfig, lazyPlugins } from 'vite-plus';
import vue from '@vitejs/plugin-vue';
import { productionMetaPlugin } from './scripts/build/productionMeta';
import { serviceWorkerPlugin } from './scripts/build/serviceWorker';
import { resolveBasePath } from './scripts/lib/basePath';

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
  base: resolveBasePath(process.env.VITE_BASE_PATH),
  plugins: lazyPlugins(() => [vue(), productionMetaPlugin(), serviceWorkerPlugin()]),
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
});
