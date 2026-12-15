# Cover Maker

Khmer notebook cover maker built with **Vue 3 + Vite+** and **Typst compiled to WebAssembly**. Everything runs in the browser: fill in school, class, subjects, name, and year, pick a paper size, frame, and text style, then preview and download a print-ready PDF. No server, account, upload, or external runtime request is involved.

<img src="sample-image.jpg" alt="Sample Khmer notebook covers" />

## Features

- **Khmer cover form** with inline validation for school, grade, subjects (up to 20), name, and school year.
- **Text and layout controls**: paper size (A5, A4, B5, Letter), font size (`12–32 pt`), line gap (`0–12 pt`), and text color (`#rrggbb`).
- **Built-in frames 1–10** plus validated PNG/JPEG **custom frames** (2 MiB, 64–4096 px, 16 MP max). Custom frames are session-only and are never written to `localStorage` or Cache Storage.
- **Local draft save**: text fields, design controls, and built-in frame choice are saved to `localStorage` (`cover-maker:form-draft:v1`) and restored on reload or a new tab; Clear removes the draft.
- **Fresh PWA caching**: a build-generated service worker serves navigations network-first and caches hashed JS/CSS cache-first, with immediate activation and old shell cleanup. Large content-hashed Typst WASM/fonts/frames stay in the stable `cover-maker-typst-v1` cache, pruned to current allowlisted assets.
- **Offline preview**: the last successful online shell and cached Typst assets remain available if the network is unavailable.
- **Accessibility**: named form landmark, connected labels, required/error semantics with live regions, visible focus styles, 44 px targets, focus management on validation and custom-frame removal, and light/dark axe checks.
- **Responsive UI**: split-pane desktop layout, sticky mobile preview, automatic light/dark theming, and no horizontal overflow.

## Tech stack

- Vue 3 + TypeScript
- Vite+ (`vp check`, `vp test`, `vp build`, `vp dev`, `vp preview`)
- Typst 0.14 via `@myriaddreamin/typst.ts` in a dedicated Web Worker
- Playwright, Axe, Vitest (via `vite-plus/test`)
- Static GitHub Pages deployment with generated `dist/sw.js`, SEO metadata, `robots.txt`, and `sitemap.xml`

## Commands

```bash
npm ci
npm run dev          # http://localhost:5173/cover-maker/
npm run check        # formatting, lint, and type-aware checks
npm run typecheck
npm run test:unit
npm run build
npm run check:dist   # CSP, metadata, size budgets, and service worker checks
npm run test:e2e
npm run preview      # serves the production build
```

## Deployment

Push to `main`; `.github/workflows/ci-cd.yml` verifies the app and deploys `dist/` to GitHub Pages. Set **Pages → Source** to **GitHub Actions** once.

- `VITE_BASE_PATH` defaults to `/cover-maker/`; use `VITE_BASE_PATH=/` for a custom domain at the site root.
- `VITE_SITE_URL` defaults to `https://samithseu.github.io/cover-maker/` and controls canonical/Open Graph/Twitter URLs, JSON-LD, `robots.txt`, and `sitemap.xml`.

Example custom-domain build: `VITE_BASE_PATH=/ VITE_SITE_URL=https://example.com/ npm run build`.

## Privacy & security

All data stays local: strict production CSP, zero external runtime requests, no uploads, and session-only custom frames that never enter persistent storage.
