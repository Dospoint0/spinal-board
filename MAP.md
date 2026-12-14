# Spinal Board
What it is: A browser and Electron editor for assembling animated scenes and exporting interactive live wallpapers.
How it runs: esbuild bundles `src/editor/main.js`, `src/wallpaper/wallpaper.js` and `src/wallpaper/export-wallpaper.js`; Electron starts the same local server used during development.
Language and comments: JavaScript (ES2022 browser modules, Node.js 20+); JSDoc blocks with In / Out / Why for changed functions.

## Commands
- Install: `pnpm install`
- Build: `pnpm run build`
- Run: `pnpm run serve` (local editor) or `pnpm run electron` (desktop), after building
- Build static site: `node scripts/build-pages.mjs`
- Test all: `pnpm test` | one spec: `pnpm exec playwright test tests/e2e/scenes.spec.js`; build first and install Chromium with `PLAYWRIGHT_BROWSERS_PATH=.pw-browsers pnpm exec playwright install chromium` if missing
- Include Electron tests (headless Linux): `RUN_ELECTRON=1 LWPG_ELECTRON_NO_SANDBOX=1 xvfb-run -a pnpm test` with Electron and Xvfb installed
- Lint / format: not configured; whitespace check: `git diff --check`
- After every major change: commit, then `git push origin test` (work happens on the `test` branch; owner instruction 2026-12-14)

## Modules
| Folder | Responsible for | Depends on |
|---|---|---|
| `src/runtime/` | Scene playback, model rendering, voice audio, speech bubbles | Vendored Spine runtimes, optional Cubism |
| `src/library/` | Available models/media: folder scanning, bundled assets, manifest | `src/runtime/` |
| `src/guides/` | DOM-free perspective solving and scale maths | none |
| `src/export/` | Browser-side wallpaper ZIP packaging | `src/runtime/`, `src/library/` |
| `src/wallpaper/` | Wallpaper entries (live page and exported package) | `src/runtime/`, `src/library/` |
| `src/editor/` | Editor UI and wiring (being split, B-001.3) | all `src/` modules above; root HTML/CSS |
| `scripts/` | Local server, filesystem library scanning, wallpaper packaging, build tooling | `src/library/`, `src/runtime/bubble-config.js`, Node APIs |
| `electron/` | Desktop process, local server lifecycle, native folder bridge | `scripts/serve.mjs`, Electron |
| `tests/` | Browser, desktop and pure-function regression coverage | Built editor, local server and public sample fixtures |

## Common tasks -> where to start
- Editor scenes, selection, scale, layers or guide tools -> `src/editor/SUMMARY.md`
- Playback, rendering, click animations or bubbles -> `src/runtime/SUMMARY.md`
- Perspective maths -> `src/guides/SUMMARY.md`; library scanning -> `src/library/SUMMARY.md`
- Exported wallpaper behavior -> `src/wallpaper/SUMMARY.md`, `src/export/SUMMARY.md`
- Local API or desktop startup -> `scripts/serve.mjs` or `electron/main.cjs`
- Verify editor behavior -> `tests/e2e/` (specs named by feature)
- Review migration and TODO status -> `BACKLOG.md`

## Glossary
- Scene: a named snapshot of sprites, layers, backdrop and perspective settings.
- Sprite: one stage instance of a model or media asset.
- Backdrop: the scene background; an image can have its own default guide set.

## Conventions (decided by the owner; see DECISIONS.md)
- `src/` is migrating step by step to `runtime/`, `library/`, `guides/`, `export/`, `wallpaper/`, `editor/` (later `viewer/`); see BACKLOG B-001.
- UI keeps the existing pixel-art design language and its two colour themes (more may come later).
- Assets and audio: code-generated or royalty-free only; no AI-generated assets.
- Animation authoring writes into model assets. Layer/element lock and visibility are saved in scenes but not applied on export.

## Pre-approved (no need to ask)
- No new libraries or patterns recorded yet.

## Do not read
`node_modules/`, `vendor/`, `dist/`, `out/`, `release/`, `test-results/`, `.pw-browsers/`, `.fixtures/`, `.scratch/`.

## Project overrides
None.
