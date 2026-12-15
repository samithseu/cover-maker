# Cover Maker

Khmer notebook cover maker built with **Vue 3 + Vite+** and **Typst compiled to WebAssembly**. Everything runs in the browser: fill in school, class, subjects, name, and year, pick a paper size, frame, and text style, then preview and download a print-ready PDF. No server, account, upload, or external runtime request is involved.

<img src="sample-image.jpg" alt="Sample Khmer notebook covers" />

## Features

- **Khmer cover form** with inline validation for school, grade, subjects (up to 20), name, and school year.
- **Text and layout controls**: paper size (A5, A4, B5, Letter), font size (`12–32 pt`), line gap (`0–12 pt`), and text color (`#rrggbb`).
- **Built-in frames 1–10** plus validated PNG/JPEG **custom frames** (2 MiB, 64–4096 px, 16 MP max). Custom frames are session-only and are never written to `localStorage`, Session Storage, IndexedDB, OPFS, or Cache Storage.
- **Local draft save**: text fields, design controls, and built-in frame choice are saved to `localStorage` (`cover-maker:form-draft:v1`) and restored on reload or a new tab; Clear removes the draft. Corrupt, oversized, wrong-version, and `"__proto__"` payloads are rejected safely.
- **Fresh PWA caching**: a build-generated service worker serves navigations network-first and caches hashed JS/CSS cache-first, with immediate activation and old shell cleanup. Large content-hashed Typst WASM/fonts/frames stay in the stable `cover-maker-typst-v1` cache, pruned to current allowlisted assets. Service worker only handles same-origin GET requests under the configured base path.
- **Offline preview and PDF export**: after an online warm-up, the cached shell plus the `cover-maker-typst-v1` assets let you reload offline, render the preview, and export a PDF. The hashed header logo is outside the worker's JS/CSS-only immutable allowlist and may be served from the browser HTTP cache or be unavailable offline.
- **Accessibility**: named form landmark, connected labels, required/error semantics with live regions, visible focus styles, 44 px targets, focus management on validation and custom-frame removal, and light/dark axe checks.
- **Responsive UI**: split-pane desktop layout, sticky mobile preview, automatic light/dark theming, and no horizontal overflow.

## Tech stack

- Vue 3 + TypeScript
- Vite+ (`vp check`, `vp test`, `vp build`, `vp dev`, `vp preview`)
- Typst 0.14 via `@myriaddreamin/typst.ts` in a dedicated Web Worker
- Playwright, Axe, Vitest (via `vite-plus/test`)
- Static GitHub Pages deployment with generated `dist/sw.js`, SEO metadata, `robots.txt`, and `sitemap.xml`

## Architecture and folder tree

```text
src/
  app/
    main.ts                      # bootstrap; mounts app, imports styles, schedules PWA
    App.vue                      # thin orchestration root
    env.d.ts
    styles/                      # tokens, base, layout, form, design-controls, preview, responsive
  domain/
    cover/                       # pure schema, defaults, limits, catalogs, validation, draft codec
      types.ts defaults.ts limits.ts papers.ts frames.ts style.ts
      customFrame.ts validation.ts draft.ts
  shared/
    assets/frameAssets.ts        # Vite ?url frame manifest adapter
  features/
    cover/
      components/                # CoverForm, CoverTextField, FormHeader, FormActions,
                                 # CoverDesignControls, PaperSizeField, RangeField,
                                 # TextColorField, FrameTypeField, CustomFrameField, CoverPreview
      composables/               # useCoverForm, useCoverDraft, useCustomFrameUpload,
                                 # usePdfDownload, useRestoreAnnouncement
      model/                     # fieldMeta, previewStatus
      services/                  # customFrameReader, draftStorage
  engine/
    index.ts                     # public engine API for features/app
    protocol.ts protocolGuards.ts errors.ts useCoverEngine.ts
    client/workerClient.ts
    worker/                      # compiler.worker.ts, jobQueue.ts, compilerRuntime.ts, compileDocument.ts
    template/                    # template.ts, cover.typ
    assets/                      # urls.ts, cache.ts, fetcher.ts, loaders.ts
    renderer/renderer.ts
    cache/previewCache.ts
  pwa/                           # registerServiceWorker.ts, scheduleRegistration.ts
scripts/
  config/                        # site.ts, budgets.ts, assets.ts (single sources of truth)
  lib/                           # basePath.ts, siteUrl.ts, html.ts, files.ts, png.ts, gzip.ts
  build/                         # productionMeta.ts, serviceWorker.ts
  verify/                        # checkDist.ts + checks/* hardened dist verification
  assets/generate-brand-assets.ts
  maintenance/derive-inter-static.ts
tests/
  unit/                          # mirrored domain/features/engine/pwa/scripts + architecture.test.ts
  e2e/                           # Playwright specs, fixtures, helpers, visual snapshots
```

**Layer rules** (enforced statically by `tests/unit/architecture.test.ts`):

- `domain/cover` imports only domain code — no Vue, DOM, storage, browser image APIs, Vite asset imports, engine/features/app, or Node APIs.
- `shared/assets` imports domain code and Vite asset URLs only.
- `engine` imports domain/shared/engine modules (plus approved runtime packages: Vue and Typst) and exposes a public API only through `src/engine/index.ts`.
- `features` imports domain/shared/features and the engine public barrel only — no deep engine imports.
- `app` composes features, engine public API, PWA, and domain; `pwa` is standalone.
- No circular file dependencies, and legacy flat paths are absent.

## Commands

```bash
npm ci
npm run dev          # http://localhost:5173/cover-maker/
npm run check        # formatting, lint, and type-aware checks
npm run typecheck
npm run test:unit    # mirrored unit tests + architecture guard
npm run build        # vue-tsc --noEmit && vp build
npm run check:dist   # hardened CSP/SEO/SW/manifest/assets/budgets/security checks
npm run test:e2e
npm run preview      # serves the production build
npm run verify       # check + typecheck + test:unit + build + check:dist
npm run assets:brand # regenerate brand PNGs (requires Playwright Chromium)
npm run fonts:derive # regenerate Inter statics from an explicit InterVariable.ttf + Python fonttools
```

`check:dist` prints raw/gzip sizes and headroom for initial JS+CSS, compiler worker, renderer chunk, service worker, and OG image, and verifies strict CSP tokens, metadata/JSON-LD/robots/sitemap, manifest icon containment/type/purpose, asset containment/existence, exact generated `sw.js` render + allowlist + syntax parse, SVG/JSON/webmanifest dist scans, source maps/stray/secret files, and binary-safe source policy scans.

## Environment variables and propagation

- `VITE_BASE_PATH` defaults to `/cover-maker/`; use `VITE_BASE_PATH=/` for a custom domain at the site root. `scripts/lib/basePath.ts` normalizes leading/trailing slashes for one value shared by the Vite `base`, production metadata `%BASE_URL%` replacement, PWA registration scope/script URL, generated service worker `BASE_PATH`/allowlists, Playwright `baseURL`/webServer URL, and `check:dist` expected prefixes.
- `VITE_SITE_URL` defaults to `https://samithseu.github.io/cover-maker/`. `scripts/lib/siteUrl.ts` validates `http`/`https`, trims query/hash, and adds a trailing slash. It drives canonical/Open Graph/Twitter URLs, JSON-LD, `robots.txt`, `sitemap.xml`, and `check:dist` metadata verification.
- Tooling reads `process.env` directly (not `.env.local`); export values for both build and verification. Example custom-domain build/check:

```bash
VITE_BASE_PATH=/ VITE_SITE_URL=https://example.com/ npm run build
VITE_BASE_PATH=/ VITE_SITE_URL=https://example.com/ npm run check:dist
npm run build && npm run check:dist   # restore default dist
```

## E2E and CI behavior

- Install browsers once with `npx playwright install --with-deps chromium` (E2E runs Chromium only, `workers: 1` because PWA mutation tests rewrite files in `dist/` and restore them atomically with integrity checks).
- Locally, `playwright.config.ts` builds then previews `dist/` unless an existing preview server is reused. In CI (`CI=true`) the webServer command is preview-only so the exact artifact built and checked earlier is tested without rebuilding.
- `.github/workflows/ci-cd.yml` uses the Node version from `.nvmrc` (24), keeps SHA-pinned actions and minimal permissions, runs `npm run check`, `typecheck`, `test:unit`, builds once, runs `check:dist` on that build, runs E2E against that same `dist/`, audits production dependencies, and uploads/deploys only that verified `dist/` artifact to GitHub Pages.
- PWA/E2E tests that mutate `dist/index.html`, `dist/manifest.webmanifest`, or `dist/favicon-32.png` go through `tests/e2e/helpers/distMutation.ts`, which restores every touched file byte-for-byte even on failure.

## Visual snapshot updates

Visual snapshots live in `tests/e2e/visual.spec.ts-snapshots/`. Refactors and bug fixes must not change them. Only for an intentional, reviewed visual change run:

```bash
npx playwright test tests/e2e/visual.spec.ts --update-snapshots
```

Review the updated PNGs and `git diff --stat` before committing; never update snapshots to mask an unintended regression.

## Privacy and security invariants

- Strict production CSP (exact tokens): `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`.
- Zero external runtime requests, zero uploads/POSTs, no inline styles/scripts/handlers, no `v-html`/`innerHTML`/inline event handlers; previews are blob `<img>` elements.
- Custom frames are validated from bytes/headers before decode and kept session-only; they never enter localStorage, Session Storage, IndexedDB, OPFS, Cache Storage, or worker URL caches.
- Draft storage keeps the v1 key/schema (`cover-maker:form-draft:v1`) and silently ignores corrupt/oversized/wrong-version payloads; custom-frame fields are never persisted.
- Service worker only intercepts same-origin allowlisted GET requests under the configured base path; it preserves `cover-maker-typst-v1` and unrelated caches while cleaning old shell caches, and never precaches `.wasm`/`.ttf` files.

## Deployment

Push to `main`; `.github/workflows/ci-cd.yml` verifies the app and deploys the checked `dist/` to GitHub Pages. Set **Pages → Source** to **GitHub Actions** once.
