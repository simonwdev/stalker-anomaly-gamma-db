# Project: gamma-tools

## Workflow
- Use `npm run build` to verify changes — do NOT start `npm run dev` (the user runs it themselves)
- `npm run typecheck` runs `vue-tsc --noEmit` for type verification- Never add `?v=N` cache-busting query params to asset URLs
- Only make code changes when explicitly asked; discussion is not an instruction

## Git conventions
- Never use compound git commands (e.g. `cd X && git status`). Always run git commands directly from the repo root without chaining.

## Tech stack
- Vite + Vue 3 SFCs, **Options API only** (do not introduce Composition API in new components)
- `npm run dev` — Vite dev server with HMR
- `npm run build` — production build to `dist/`
- `npm run release` — build + copy Cloudflare Functions to dist
- Deploy: Cloudflare Pages via `npm run deploy`
- `npm run deploy-presence` — deploy the presence Worker (`workers/presence/`); deploy it before Pages when both change

## Project structure
Vite root is `site/`. Notable non-obvious paths:
- `site/src/App.vue` — root component; holds shared state and the `provide()` block
- `site/js/app.js` — legacy monolith (data, methods, computed, watchers) being incrementally decomposed into SFCs
- `site/src/icons.js` — tree-shaken lucide-vue-next registry (add new icons here)
- `site/src/globals.js` — temporary CDN-to-npm bridge for Fuse, FloatingUI, Chart
- `functions/` — Cloudflare Pages Functions (API)
- `workers/presence/` — separate Cloudflare Worker (online counter)
- `data/<pack>/` — CSV source files (input to data pipeline)
- `site/public/data/<pack>/` — generated JSON (output of data pipeline)
- `scripts/lib/gamma-paths.mjs` — machine paths (GAMMA install, USADE checkout) and the default `--pack` for every script

## Components
- Child components receive data via **props** and communicate back via **emits**
- Shared helpers (`t`, `formatValue`, `headerLabel`, etc.) come via Vue's **provide/inject**; new entries go in `App.vue`'s `provide()` block
- Icons use `<LucideIconName :size="N" />` — do NOT use `data-lucide` attributes or `lucide.createIcons()`

## Data pipeline
- Exporting game data (the USADE exporter), adding a pack, or updating for a new GAMMA release → `docs/adding-a-mod-pack.md`
- Run `node scripts/generate-index.mjs --pack <pack-id>` to regenerate JSON under `site/public/data/<pack>/`

## Translations
- `site/public/data/<pack>/translations.json` is **generated output** — never edit it directly
- Source translation CSVs are Windows-1251 encoded; the generation script decodes them automatically (see `docs/translation-encoding.md`)
- App UI strings (anything not from game CSVs) go in `data/app_translations.json` (en + ru both required), then regenerate
- Supplementary item name overrides go in `data/supplementary_translations.json`

## Build share codes
- Build codes are share-link IDs backed by Cloudflare KV (`BUILDS` namespace), not local encoding
- API: `functions/api/build/[[catchall]].js` — validates a build JSON, canonicalizes (sorted keys), deflates, and stores under a SHA-256 content hash
- Local dev for the API: `npm run dev:api` (wrangler pages dev with the `BUILDS` KV binding)

## Agent skills

### Issue tracker

Issues live in GitHub Issues for simonwdev/stalker-anomaly-gamma-db (via the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage labels, used as-is (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
