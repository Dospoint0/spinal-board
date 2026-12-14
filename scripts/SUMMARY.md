# scripts/
Responsible for: local HTTP serving, filesystem library access, native wallpaper packaging, and project build tooling.
Not responsible for: editor UI, scene playback, browser ZIP exports (`src/export/`), or Electron process lifecycle (`electron/`).
How it works: `serve.mjs` exposes the content library and delegates scans and exports. `export-package.mjs`
resolves scene sprites, copies the referenced assets, and writes a static wallpaper folder and ZIP.

## Public interface (other modules may call only these)
- `node scripts/serve.mjs [port]` serves on loopback; APIs: `/api/manifest`, `/api/content`, `/api/content/preview`, `/api/audio`, `/api/export`, `/api/export/open`.
- `scanContentRoot(contentDir)` returns `{ characters, warnings }` from a local library.
- `buildPackage({ name, scene, bgFile?, contentDir?, exportDir? })` returns a promise of folder/ZIP paths and counts; also exported: `CONTENT_DIR`, `exportRootDir()`, `openInFileManager(absPath)`, `sanitizeSceneName(name)`, `isAudioPath(path)`.
- `buildFixtureLibrary({ force? })` prepares `FIXTURE_LIBRARY` for tests; build/tool commands are in `MAP.md` or the script headers.

## Files
| File | Holds |
|---|---|
| `serve.mjs` | Local site and filesystem API routes |
| `scan-assets.mjs` | Node filesystem adapter for the library scanner |
| `export-package.mjs` | Offline wallpaper folder, metadata, and ZIP |
| `generate-manifest.mjs` | Bundled fallback manifest generation |
| `build-pages.mjs` | GitHub Pages artifact staging |
| `build-cubism.mjs` | Local Cubism SDK compilation; does not ship the SDK |
| `vendor-runtimes.mjs` | Spine runtime downloading and namespacing |
| `fetch-fixtures.mjs` | Test library preparation |

## Depends on
`src/library/` for scanning and bundled assets, `src/runtime/bubble-config.js` for font selection, built wallpaper templates, and vendored runtime files.

## Libraries used
- Node.js built-ins; `esbuild` for Pages and local Cubism builds. ZIP creation uses system `zip` (POSIX) or PowerShell `Compress-Archive` (Windows).

## Performance-critical
- The dynamic manifest scans the library on each request; export copies referenced files synchronously. Benchmarks: TODO: not yet reviewed.

## Gotchas
- Runtime files, licenses, and HTML script tags follow the final registry: any Spine uses all supported versions; media-only needs Spine 4.1.56 for compositing; an empty registry needs none.
- Spine `.spinal.json` companions (B-030) are copied verbatim (no validation here; the wallpaper runtime decodes them); `/api/manifest` mounts a variant's `companion` URL like `skel`/`atlas`.
- Baked JSON escapes `<` before embedding it in a script element; parsing restores the original scene data.

## Tests
`tests/e2e/export.spec.js`, `tests/e2e/bundled-export.spec.js`, `tests/e2e/library.spec.js` and `tests/e2e/companion.spec.js`; use the Playwright command in `MAP.md`. Coverage of other tools: TODO: not yet reviewed.
