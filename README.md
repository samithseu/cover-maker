# Cover Maker

Khmer notebook cover maker built with **Vue 3 + Vite+** and **Typst compiled to WebAssembly** (client-side PDF and vector preview). Covers are generated in the browser without a server. The default output is A5 (148.5 × 210 mm panels, two-up on an A4-landscape 297 × 210 mm page); other popular paper sizes are available.

The app ships a custom notebook-cover brand mark on a white background, a minimal 1200×630 white-background Open Graph/Twitter image (`public/og-image.png`) containing only the logo and Khmer title, automatic OS light/dark theming, and build-time SEO metadata/social cards without any external runtime requests.

<img src="sample-image.jpg" alt="Sample Covers"/>

## Technology

- Vite+ (`vite-plus` 1.10.0) with TypeScript — unified `vp check` (Oxlint + Oxfmt + tsrs), `vp test` (Vitest via `vite-plus/test`), `vp build`, `vp dev`, `vp preview`, and `vpx` TypeScript scripts
- Vue 3 (runtime-only, precompiled SFC templates)
- Typst 0.14 via `@myriaddreamin/typst.ts@0.7.0` in a dedicated Web Worker
- Local static assets (fonts, frame images, self-hosted icon); no external runtime requests
- GitHub Pages deployment via GitHub Actions
- Node `^22.18.0 || ^24.11.0 || >=26.0.0` (required by Vite+)

## Features

- **Khmer cover form** for school, grade, subjects (comma-separated, up to 20), name, and school year with accessible inline validation.
- **Text personalization**: global cover text size (`12–32 pt`, step 1, default `20 pt`), row gutter between the five cover text rows (`0–12 pt`, step 1, default `0 pt`), and text color (canonical `#rrggbb`, default `#000000`). Controls update the live preview and PDF output.
- **Paper sizes** (selecting the cover/panel size, automatically printed 2-up on the derived landscape page):

  | Id             | Paper    | Panel            | 2-up page        |
  | -------------- | -------- | ---------------- | ---------------- |
  | `a5` (default) | A5       | 148.5 × 210 mm   | 297 × 210 mm     |
  | `a4`           | A4       | 210 × 297 mm     | 420 × 297 mm     |
  | `b5`           | B5 (ISO) | 176 × 250 mm     | 352 × 250 mm     |
  | `letter`       | Letter   | 215.9 × 279.4 mm | 431.8 × 279.4 mm |

- **Built-in frames** 1–10 plus **custom frames**:
  - PNG or JPEG only, validated by magic bytes and browser image decoding (`createImageBitmap`).
  - Maximum 2 MiB, 64–4096 px per side, at most 16 MP, minimum 64 × 64 px.
  - Session-only: stored in memory only, never persisted to Cache Storage/IndexedDB/localStorage, cleared by Clear/remove, and gone on reload.
  - The original filename is sanitized for display text only; worker paths always use fixed virtual paths `/assets/frames/custom-frame.png` or `.jpg`.
- **No-scroll preview UX**: desktop (≥ 960 px) split-pane workspace with independently scrolling controls and an always-visible preview; mobile sticky preview stage (≤ 38dvh) at the top while the form scrolls below. A CSS-only placeholder reserves preview space and the previous preview stays visible while compiling.
- **One-line desktop header**: the Khmer title and brand icon stay on one centered row across desktop widths using container-query fluid sizing; no horizontal overflow at mobile widths.
- **Automatic OS light/dark theme**: CSS `prefers-color-scheme` tokens with matching light/dark `theme-color` meta tags; no JavaScript theme toggle or persisted preference. The rendered cover/PDF stays white paper in both themes.
- **Thin, stable scrollbars**: `scrollbar-width: thin` and `scrollbar-gutter: stable` on root, controls pane, and textarea, with theme-aware colors and a guarded WebKit fallback.
- **SEO/social/a11y**: canonical URL, Open Graph/Twitter metadata, static non-executable `WebApplication` JSON-LD, author metadata only (`meta name="author"`, `link rel="author"`, JSON-LD; no visible UI attribution), web manifest with white-background maskable icons, generated `robots.txt` + `sitemap.xml`, and a crawlable `<noscript>` fallback. All runtime requests remain same-origin.
- **White-background logo**: the supplied `cover-maker-logo.png` is used in the header, favicons, Apple touch icon, PWA/maskable icons, and OG image, always composited on white (including a white badge in the dark theme).

## Architecture

- `src/cover/types.ts` — shared `FrameId`/`FrameChoice`, `PaperSizeId`, `CustomFrameAsset`, `CoverFormState`, `CoverInput`, `FieldErrors`, and validation result contracts.
- `src/cover/papers.ts` — allowlisted paper table, defaults, and derived 2-up print page dimensions.
- `src/cover/style.ts` — default text size/gap/color, style limits, hex normalization, and RGB conversion.
- `src/cover/frames.ts` — 10 built-in frame manifest entries plus fixed custom-frame virtual paths and shared 2 MiB limit.
- `src/cover/customFrame.ts` — custom-frame limits, PNG/JPEG magic sniffing, name sanitization, metadata validation, and browser file read/decode.
- `src/cover/validation.ts` — form and worker-side defense-in-depth validation, canonical input normalization, and Khmer errors.
- `src/typst/` — Typst template (`cover.typ`) with paper/style/frame assertions, worker protocol, sandboxed compiler worker, typed client, renderer, and bounded Cache Storage loader.
  - Built-in frames use the existing bounded cache; custom frames are passed to Typst via `mapShadow` under fixed virtual paths and never touch Cache Storage.
- `src/composables/useCoverEngine.ts` — debounced latest-wins preview orchestration, parallel renderer warmup, bounded preview caching, and PDF export.
- `src/cover/previewCache.ts` — bounded in-memory LRU SVG cache for built-in frames only (keys cover every render-affecting field; custom frames are never cached).
- `src/components/` — accessible Khmer form with one-line brand header and author credit, isolated design controls (`CoverDesignControls.vue`), and isolated blob-`<img>` preview with CSS placeholder.
- `src/styles.css` — responsive split-pane desktop workspace, mobile sticky preview, light/dark semantic tokens, thin/stable scrollbars, and accessible control styling without inline styles.
- `src/assets/cover-maker-logo.png` (master), `src/assets/cover-maker-logo-header.png` (optimized header raster), `public/*.png`, `public/icons/*`, `public/manifest.webmanifest` — supplied logo master plus white-background icon family and minimal logo+Khmer-title OG image. Outputs are committed; regenerate locally with `npm run assets:brand` (uses Playwright Chromium and local fonts, no network).
- `vite.config.ts` (`productionMetaPlugin`) — injects strict production CSP/referrer, canonical/OG/Twitter URLs, static JSON-LD, and emits `robots.txt`/`sitemap.xml` from `VITE_SITE_URL` (defaults to `https://samithseu.github.io/cover-maker/`).
- `scripts/check-dist.ts` — production CSP/security/metadata/SEO/PNG/manifest/budget/WASM/forbidden-pattern checks, run via `npm run check:dist`.
- `fonts/` — Khmer Mool1 (original repo asset) plus static Inter Regular/Bold instances derived for Typst 0.14 (which does not support variable fonts). Regenerate with `npm run fonts:derive -- /path/to/InterVariable.ttf` (TypeScript script at `scripts/derive-inter-static.ts`).
- `tests/unit/` and `tests/e2e/` — Vite+ Vitest unit tests (`vite-plus/test` imports) and Playwright/Axe/PDF/SEO/theme/layout/performance end-to-end tests.

## Security model

- Production CSP injected into `dist/index.html`: `default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`, `style-src 'self'`, `img-src 'self' blob:`, `font-src 'self'`, `connect-src 'self'`, `worker-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`. No `unsafe-eval`/`unsafe-inline`, no inline styles/style attributes, and no `v-html`/`innerHTML` or inline style bindings. The only inline `<script>` permitted is one build-generated, non-executable `application/ld+json` data block validated by `check-dist.ts`; no executable inline scripts are allowed. Author and canonical/social attribution exist only in head metadata/JSON-LD (no visible UI link or name and no external anchors); `https://samith.dev/` is never loaded at runtime and all runtime requests remain same-origin.
- Typst runs with `MemoryAccessModel`, no package registry/network access, self-hosted font buffers (`assets: false`), allowlisted frame assets and fixed custom-frame paths, and JSON input via `sys.inputs` (never Typst source or raw color/filename interpolation; text color is serialized as numeric RGB `[r, g, b]`).
- Custom frames are validated on the main thread and again in the worker; bytes are copied through structured clone without detaching the main-thread buffer and are shadowed in-memory only. Custom-frame previews are never inserted into the preview SVG cache or Cache Storage.
- Preview is rendered via the Typst renderer SVG in an isolated blob `<img>` (renderer JS output disabled). No custom-frame thumbnail `<img>` is rendered.
- No external network requests at runtime. GitHub Pages cannot set custom HTTP headers (COOP/COEP/CSP headers), so the app relies on single-threaded WASM and meta CSP; `COOP`/`COEP` are not required.
- Initial JS + CSS is budgeted at ≤ 42 KB gzip (compiler worker JS ≤ 36 KB gzip, renderer lazy chunk ≤ 8 KB gzip), WASM remains lazily loaded on the first valid compile, and Cache Storage only holds same-origin built-in assets (`cover-maker-typst-v1`). Renderer loading starts in parallel with compiler loading after valid input; large asset buffers avoid redundant copies; default preview debounce is 100 ms; built-in previews use a bounded 6-entry / 3 MiB LRU SVG cache (cache hits bypass debounce), and superseded active preview results are not transferred from the worker.

## Development

```bash
npm ci
npm run dev          # served at http://localhost:5173/cover-maker/
npm run check        # Vite+ formatting, Oxlint, and type-aware checks
npm run typecheck    # vue-tsc --noEmit
npm run lint         # vp lint
npm run fmt          # vp fmt
npm run test:unit    # vp test run
npm run build        # vue-tsc --noEmit && vp build
npm run check:dist   # vpx scripts/check-dist.ts
npm run test:e2e
npm run assets:brand # regenerate icon PNGs + og-image.png (needs Playwright Chromium)
npm run fonts:derive -- /path/to/InterVariable.ttf
```

Local preview serves the production build under `/cover-maker/`:

```bash
npm run build
npm run preview
```

## Deployment (GitHub Pages)

1. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**.
2. Push to `main`. `.github/workflows/ci-cd.yml` runs verification (Vite+ check, typecheck, unit, build, dist checks, E2E, production audit) and deploys `dist/` to `https://<owner>.github.io/<repo>/` only when verification passes.
3. Vite base path defaults to `/cover-maker/`; override with `VITE_BASE_PATH` (for example `VITE_BASE_PATH=/` for a custom domain). Canonical/social URLs default to `https://samithseu.github.io/cover-maker/`; override with `VITE_SITE_URL` (trailing slash normalized) and rebuild so metadata, `robots.txt`, `sitemap.xml`, and JSON-LD stay consistent. For a custom domain at root: `VITE_BASE_PATH=/ VITE_SITE_URL=https://example.com/ npm run build`.

Known limitations: the first valid form state downloads the ~28 MB compiler WASM (~11 MB gzip) on demand; Cache Storage reuses it on repeat visits where available. The performance improvements target initial payload, parallel renderer/compiler loading, copy overhead, debounce/warm-up latency, and caching rather than eliminating that irreducible cold Typst WASM download. Light/dark follows the OS preference only (no manual toggle/persistence); no SSR/prerender framework, Typst package imports, custom font uploads, SVG/GIF/WebP frames, or persistence across reloads are supported.
