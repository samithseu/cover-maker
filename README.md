# Cover Maker

Khmer notebook cover maker built with **Vue 3 + Vite+** and **Typst compiled to WebAssembly** (client-side PDF and vector preview). Covers are generated in the browser without a server. The default output is A5 (148.5 × 210 mm panels, two-up on an A4-landscape 297 × 210 mm page); other popular paper sizes are available.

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

## Architecture

- `src/cover/types.ts` — shared `FrameId`/`FrameChoice`, `PaperSizeId`, `CustomFrameAsset`, `CoverFormState`, `CoverInput`, `FieldErrors`, and validation result contracts.
- `src/cover/papers.ts` — allowlisted paper table, defaults, and derived 2-up print page dimensions.
- `src/cover/style.ts` — default text size/gap/color, style limits, hex normalization, and RGB conversion.
- `src/cover/frames.ts` — 10 built-in frame manifest entries plus fixed custom-frame virtual paths and shared 2 MiB limit.
- `src/cover/customFrame.ts` — custom-frame limits, PNG/JPEG magic sniffing, name sanitization, metadata validation, and browser file read/decode.
- `src/cover/validation.ts` — form and worker-side defense-in-depth validation, canonical input normalization, and Khmer errors.
- `src/typst/` — Typst template (`cover.typ`) with paper/style/frame assertions, worker protocol, sandboxed compiler worker, typed client, renderer, and bounded Cache Storage loader.
  - Built-in frames use the existing bounded cache; custom frames are passed to Typst via `mapShadow` under fixed virtual paths and never touch Cache Storage.
- `src/composables/useCoverEngine.ts` — debounced latest-wins preview orchestration and PDF export.
- `src/components/` — accessible Khmer form, isolated design controls (`CoverDesignControls.vue`), and isolated blob-`<img>` preview with CSS placeholder.
- `src/styles.css` — responsive split-pane desktop workspace, mobile sticky preview, and accessible control styling without inline styles.
- `fonts/` — Khmer Mool1 (original repo asset) plus static Inter Regular/Bold instances derived for Typst 0.14 (which does not support variable fonts). Regenerate with `npm run fonts:derive -- /path/to/InterVariable.ttf` (TypeScript script at `scripts/derive-inter-static.ts`).
- `scripts/check-dist.ts` — production CSP/security/budget/WASM/forbidden-pattern checks, run via `npm run check:dist`.
- `tests/unit/` and `tests/e2e/` — Vite+ Vitest unit tests (`vite-plus/test` imports) and Playwright/Axe/PDF end-to-end tests.

## Security model

- Production CSP injected into `dist/index.html`: `default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`, `style-src 'self'`, `img-src 'self' blob:`, `font-src 'self'`, `connect-src 'self'`, `worker-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`. No `unsafe-eval`/`unsafe-inline`, no inline scripts/styles/style attributes, and no `v-html`/`innerHTML` or inline style bindings.
- Typst runs with `MemoryAccessModel`, no package registry/network access, self-hosted font buffers (`assets: false`), allowlisted frame assets and fixed custom-frame paths, and JSON input via `sys.inputs` (never Typst source or raw color/filename interpolation; text color is serialized as numeric RGB `[r, g, b]`).
- Custom frames are validated on the main thread and again in the worker; bytes are copied through structured clone without detaching the main-thread buffer and are shadowed in-memory only.
- Preview is rendered via the Typst renderer SVG in an isolated blob `<img>` (renderer JS output disabled). No custom-frame thumbnail `<img>` is rendered.
- No external network requests at runtime. GitHub Pages cannot set custom HTTP headers (COOP/COEP/CSP headers), so the app relies on single-threaded WASM and meta CSP; `COOP`/`COEP` are not required.
- Initial JS + CSS is budgeted at ≤ 70 KB gzip, WASM remains lazily loaded on the first valid compile, and Cache Storage only holds same-origin built-in assets (`cover-maker-typst-v1`).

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
3. Vite base path defaults to `/cover-maker/`; override with `VITE_BASE_PATH` (for example `VITE_BASE_PATH=/` for a custom domain).

Known limitations: the first valid form state downloads the ~28 MB compiler WASM (~11 MB gzip) on demand; Cache Storage reuses it on repeat visits where available. No Typst package imports, custom font uploads, SVG/GIF/WebP frames, or persistence across reloads are supported.
