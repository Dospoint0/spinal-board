# Spinal Board
What it is: A browser and Electron editor for assembling animated scenes and exporting interactive live wallpapers.
How it runs: esbuild bundles `src/main.js`, `src/wallpaper.js`, and `src/export-wallpaper.js`; Electron starts the same local server used during development.
Language and comments: JavaScript (ES2022 browser modules, Node.js 20+); JSDoc blocks with In / Out / Why for changed functions.

## Commands
- Install: `pnpm install`
- Build: `pnpm run build`
- Run: `pnpm run serve` (local editor) or `pnpm run electron` (desktop), after building
- Build static site: `node scripts/build-pages.mjs`
- Test all: `pnpm test` | one spec: `pnpm exec playwright test tests/e2e/scenes.spec.js`; build first and install Chromium with `PLAYWRIGHT_BROWSERS_PATH=.pw-browsers pnpm exec playwright install chromium` if missing
- Include Electron tests (headless Linux): `RUN_ELECTRON=1 LWPG_ELECTRON_NO_SANDBOX=1 xvfb-run -a pnpm test` with Electron and Xvfb installed
- Lint / format: not configured; whitespace check: `git diff --check`

## Modules
| Folder | Responsible for | Depends on |
|---|---|---|
| `src/` | Editor coordination, scene playback, asset loading, browser export | Root HTML/CSS, existing browser libraries and animation runtimes; optionally local server APIs |
| `scripts/` | Local server, filesystem library scanning, wallpaper packaging, build tooling | Selected `src/` modules and Node APIs |
| `electron/` | Desktop process, local server lifecycle, native folder bridge | `scripts/serve.mjs`, Electron |
| `tests/` | Browser, desktop and pure-function regression coverage | Built editor, local server and public sample fixtures |

## Common tasks -> where to start
- Editor scenes, selection, scale or perspectives -> `src/SUMMARY.md`
- Local API or desktop startup -> `scripts/serve.mjs` or `electron/main.cjs`
- Verify editor behavior -> `tests/e2e/` (specs named by feature)
- Review migration and TODO status -> `BACKLOG.md`

## Glossary
- Scene: a named snapshot of sprites, layers, backdrop and perspective settings.
- Sprite: one stage instance of a model or media asset.
- Backdrop: the scene background; an image can have its own default guide set.

## Conventions (decided by the owner; see DECISIONS.md)
- None recorded yet.

## Pre-approved (no need to ask)
- No new libraries or patterns recorded yet.

## Do not read
`node_modules/`, `vendor/`, `dist/`, `out/`, `release/`, `test-results/`, `.pw-browsers/`, `.fixtures/`, `.scratch/`.

## Project overrides
None.
