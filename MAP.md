# Spinal Board
What it is: A browser and Electron editor for assembling animated scenes and exporting interactive live wallpapers.
How it runs: esbuild bundles the editor, the standalone browser viewer (`viewer.html`), and the live and exported wallpaper runtimes. Electron starts the same local server used during development.
Language and comments: JavaScript (ES2022 browser modules, Node.js 20+); JSDoc blocks with In / Out / Why for changed functions. Editor sub-modules use `createX(deps)` factories and never import `main.js`.

## Commands
- Install: `pnpm install`
- Build: `pnpm run build`
- Run: `pnpm run serve` (local editor) or `pnpm run electron` (desktop), after building
- Build static site: `node scripts/build-pages.mjs`
- Build Windows installer: `pnpm run dist:win` (Windows, or a host with Wine and electron-builder’s Windows build tools)
- Test all: `pnpm test` | one spec: `pnpm exec playwright test tests/e2e/scenes.spec.js`; build first and install Chromium with `PLAYWRIGHT_BROWSERS_PATH=.pw-browsers pnpm exec playwright install chromium` if missing
- Second suite at the same time (e.g. from a git worktree): set `LWPG_TEST_PORT=<free port>`; give the worktree its own `.fixtures/` copy, since export tests write to `.fixtures/exports`
- Include Electron tests (headless Linux): `RUN_ELECTRON=1 LWPG_ELECTRON_NO_SANDBOX=1 xvfb-run -a pnpm test` with Electron and Xvfb installed
- Agent sandboxes: pnpm's pre-run dependency check fails there; add `--config.verify-deps-before-run=false` (e.g. `pnpm --config.verify-deps-before-run=false run build`). Test runs set `LWPG_NO_FILE_MANAGER=1` (Playwright config) so exports never open the file manager
- Lint / format: not configured; whitespace check: `git diff --check`
- Never commit `AGENTS.md`, `DECISIONS.md`, `LIBRARIES.md` (owner, 2026-12-14; listed in `.git/info/exclude`)
- After every major change: commit, then `git push origin test` (work happens on the `test` branch; owner instruction 2026-12-14)

## Modules
| Folder | Responsible for | Depends on |
|---|---|---|
| `src/runtime/` | Scene playback, model rendering, saved PNG edit replay, `.spinal.json` companion reading, voice audio, speech bubbles | `src/pixel-editing/`, `src/drawing/` (hitbox shapes), vendored Spine runtimes, optional Cubism |
| `src/library/` | Available models/media: folder scanning, bundled assets, manifest | `src/runtime/` |
| `src/guides/` | DOM-free perspective solving, auto-sizing, depth order, guide settings, geometry and empty-backdrop presets | none |
| `src/drawing/` | DOM-free hitbox polygons, thick strokes, simplification, smoothing, hit-testing and bone-space transforms | none |
| `src/pixel-editing/` | DOM-free validation and replay of per-sprite image edit lists on raw RGBA buffers | none |
| `src/export/` | Browser-side wallpaper ZIP packaging | `src/runtime/`, `src/library/` |
| `src/wallpaper/` | Wallpaper entries (live page and exported package) | `src/runtime/`, `src/library/` |
| `src/editor/` | Editor UI: `main.js` composes sub-modules and hosts the selected asset configurer | `src/runtime/`, `src/library/`, `src/guides/`, `src/export/`, `src/viewer/`; root HTML/CSS |
| `src/viewer/` | Shared single-asset preview, Spine companion drafts and PNG tools; browser file/folder opening and web saves | `src/runtime/`, `src/pixel-editing/`, `src/drawing/`, `src/library/`, `src/export/` |
| `scripts/` | Local server, filesystem library scanning, wallpaper packaging, build tooling | `src/library/`, `src/runtime/` (bubble config, companion decoder), Node APIs |
| `electron/` | Desktop process, local server lifecycle, native folder bridge | `scripts/serve.mjs`, Electron |
| `tests/` | Browser, desktop and pure-function regression coverage | Built editor, local server and public sample fixtures |

## Common tasks -> where to start
- Any editor control -> `src/editor/SUMMARY.md`, then the sub-module's `SUMMARY.md` (e.g. `src/editor/layers/`)
- Standalone or embedded asset preview and file edits -> `src/viewer/SUMMARY.md`; open `/viewer.html` or use an asset's Edit button in the editor
- Stage view zoom or pointer → stage coordinates -> `src/editor/view-zoom/SUMMARY.md`
- Playback, rendering, click animations or bubbles -> `src/runtime/SUMMARY.md`
- Hitbox shapes and hit-testing -> `src/drawing/SUMMARY.md`
- Image edit-list format and replay -> `src/pixel-editing/SUMMARY.md`
- Companion files (`.spinal.json`: hitboxes, actions, part defaults) -> `src/runtime/companion-format.js` NOTES; association in `src/library/SUMMARY.md`
- Perspective maths, auto-sizing, depth order, presets -> `src/guides/SUMMARY.md`; library scanning -> `src/library/SUMMARY.md`
- Exported wallpaper behavior -> `src/wallpaper/SUMMARY.md`, `src/export/SUMMARY.md`
- Local API, server export or build tooling -> `scripts/SUMMARY.md`; desktop startup -> `electron/main.cjs`
- Verify editor behavior -> `tests/SUMMARY.md`, then `tests/e2e/` (specs named by feature)
- Review migration and TODO status -> `BACKLOG.md`; deferred ideas -> `LONG_TERM_GOALS.md`

## Glossary
- Scene: a named snapshot of sprites, layers, backdrop and perspective settings.
- Sprite: one stage instance of a model or media asset.
- Backdrop: the scene background; an image can have its own default guide set.

## Conventions (decided by the owner; see DECISIONS.md)
- `src/` modules: `runtime/`, `library/`, `guides/`, `drawing/`, `pixel-editing/`, `export/`, `wallpaper/`, `editor/`, `viewer/`; see DECISIONS 2026-12-14.
- UI keeps the existing pixel-art design language and its two colour themes (more may come later).
- Assets and audio: code-generated or royalty-free only; no AI-generated assets.
- Animation authoring writes into model assets. Layer/element lock and visibility are saved in scenes but not applied on export.

## Pre-approved (no need to ask)
- Libraries (PNG toolset, 2026-12-14): cropperjs, @jsquash/resize, glfx.js, gl-chromakey. Smooth resize uses native Canvas 2D (B-040).
- Icons (2026-12-15): Pixelarticons free MIT SVGs, copied into `assets/icons/` as needed.
- Patterns: per-sprite image edits stored as a replayable edit list in the scene

## Do not read
`node_modules/`, `vendor/`, `dist/`, `out/`, `release/`, `test-results/`, `.pw-browsers/`, `.fixtures/`, `.scratch/`.

## Project overrides
None.
