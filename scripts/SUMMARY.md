# scripts/
Responsible for: local HTTP serving, filesystem library access, native wallpaper packaging, and project build tooling.
Not responsible for: editor UI, scene playback, browser ZIP exports (`src/export/`), or Electron process lifecycle (`electron/`).
How it works: `serve.mjs` exposes the content library and delegates scans and exports. `export-package.mjs`
resolves scene sprites, copies the referenced assets, and writes a static wallpaper folder and ZIP.

## Public interface (other modules may call only these)
- `node scripts/serve.mjs [port]` serves on loopback; APIs: `/api/manifest`, `/api/content`, `/api/content/preview`, `/api/audio`, `/api/export`, `/api/export/open`, and token+same-host-Origin protected `POST /api/save/grants`, `/api/save`, `/api/save/undo`.
- `createAssetSaveService({ contentDir, backupParent? })` returns `{ grantFolder(path) -> {id,path,name}, save(payload) -> {ok,key,files,written,unchanged,targetPath,targetHash}, undo({key}) -> {ok,key,canUndo,targetPath,targetHash}, setContentDir(path), close(), dispose() }`; errors carry `{status, code, message}`.
- `scanContentRoot(contentDir)` returns `{ characters, warnings }` from a local library.
- `buildPackage({ name, scene, bgFile?, contentDir?, exportDir? })` returns a promise of folder/ZIP paths, counts and `omittedCompanions: [{ path, reason }]`; also exported: `CONTENT_DIR`, `exportRootDir()`, `openInFileManager(absPath)`, `sanitizeSceneName(name)`, `isAudioPath(path)`.
- `buildFixtureLibrary({ force? })` prepares `FIXTURE_LIBRARY` for tests; build/tool commands are in `MAP.md` or the script headers.

## Files
| File | Holds |
|---|---|
| `serve.mjs` | Local site and filesystem API routes |
| `asset-save.mjs` | Grant-scoped safe writer, conflict checks, undo history and private backups |
| `scan-assets.mjs` | Node filesystem adapter for the library scanner |
| `export-package.mjs` | Offline wallpaper folder, metadata, and ZIP |
| `generate-manifest.mjs` | Bundled fallback manifest generation |
| `build-pages.mjs` | GitHub Pages artifact staging (editor, standalone viewer and wallpaper bundles) |
| `build-cubism.mjs` | Local Cubism SDK compilation; does not ship the SDK |
| `vendor-runtimes.mjs` | Spine runtime downloading and namespacing |
| `fetch-fixtures.mjs` | Test library preparation |

## Depends on
`src/library/` for scanning and bundled assets, `src/library/spine-save-paths.js` for exact Spine dependencies, `src/runtime/companion-format.js` and `companion-encode.js` for companions, `src/runtime/bubble-config.js` for fonts, built wallpaper templates, and vendored runtime files.

## Libraries used
- Node.js built-ins; `esbuild` for Pages and local Cubism builds. ZIP creation uses system `zip` (POSIX) or PowerShell `Compress-Archive` (Windows).

## Performance-critical
- The dynamic manifest scans the library on each request; export copies referenced files synchronously. Benchmarks: TODO: not yet reviewed.

## Gotchas
- Runtime files, licenses, and HTML script tags follow the final registry: any Spine uses all supported versions; media-only needs Spine 4.1.56 for compositing; an empty registry needs none.
- `/api/manifest` mounts `companion` like `skel`/`atlas`. Export validates the exact bytes it will write and reports unusable companions without dropping the skeleton. Keep the decoder and `src/drawing/shapes.js` in Electron's file list (B-041); the save route also needs `src/library/spine-save-paths.js`, `src/library/atlas-page-names.js` and `src/runtime/companion-encode.js` there.
- Baked JSON escapes `<` before embedding it in a script element; parsing restores the original scene data.
- Safe saves require `LWPG_WRITE_TOKEN` plus an exact same-host `Origin`; an empty token disables all three save routes with JSON 403. Grant paths must be existing directories; every output stays under its canonical root with no symlink components/targets.
- `/api/export/open` (also called right after every server export) runs the host file manager (`xdg-open`/`open`/`explorer.exe`); `LWPG_NO_FILE_MANAGER=1` skips that and still answers ok. `playwright.config.mjs` sets it, so test exports no longer open Thunar windows.
- Backups live only in a mkdtemp directory (0700, files 0600) under the OS temp dir (or `backupParent`), never inside content or grants; undo and `close`/`dispose` (also server close/signals/exit) delete them. Conflict checks use SHA-256 of disk bytes and the session's `lastWritten` map.

## Tests
`tests/e2e/export.spec.js`, `tests/e2e/bundled-export.spec.js`, `tests/e2e/library.spec.js` and `tests/e2e/companion.spec.js`; use the Playwright command in `MAP.md`. Coverage of other tools: TODO: not yet reviewed.
