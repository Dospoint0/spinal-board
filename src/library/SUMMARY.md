# src/library/
Responsible for: knowing which models and media are available (folder scanning, bundled assets, fallback manifest, browser folder libraries), planning exact Spine save dependencies, and browser folder save/backup fallbacks.
Not responsible for: loading or rendering assets (`src/runtime/`), or picker UI and thumbnails (`src/editor/`).
How it works: `library-scan` turns a folder tree into a character manifest. It runs in Node (`scripts/scan-assets.mjs`, local server) and in the browser (`browser-library`, through the File System Access API or dropped folders). `manifest-loader` asks the server first and falls back to the generated `manifest.js`. `spine-save-paths` reads atlas page headers for exact files; `browser-save` writes through user-granted handles with private backups and conflict hashes.

## Public interface (other modules may call only these)
- `library-scan.js`: `createLibraryScanner` (also used by `scripts/`)
- `bundled-library.js`: `BUNDLED_CHARACTERS`, `bundledWallpaperAsset` (also used by `scripts/export-package.mjs`)
- `manifest-loader.js`: `loadLibrary`
- `browser-library.js`: `readBrowserLibrary`, `saveBrowserLibrary`, `supportsFolderAccess`, `pickFolderLibrary`, `folderPermission`, `readFolderLibrary` (returns the source `handle` too), `libraryFiles`, `droppedLibrary`, `folderSelection`, `droppedSelection`, `prepareBrowserLibrary` (result includes `handle` for file-system-access libraries)
- `spine-save-paths.js`: `spineSavePaths(variant, atlasText)` -> exact `{ skeleton, atlas, textures, companion }` relative paths or null.
- `atlas-page-names.js`: `atlasPageNames(text)` -> ordered atlas page names; refuses ambiguous sections.
- `content-hash.js`: `sha256Hex(bytes) -> Promise<string>`.
- `browser-save.js`: `supportsBrowserSaveFolder`, `pickSaveFolder`, `requestSaveFolderPermission`, `rememberedSaveFolder`, `rememberSaveFolder`, `sweepBrowserSaveBackups`, `installBrowserSaveCleanup`, `browserSaveFiles`, `getBrowserSaveZipFiles`, `saveBrowserAsset({ payload, mode, rootHandle, assets })`, `undoBrowserAsset({ key, rootHandle })`.

## Files
| File | Holds |
|---|---|
| `library-scan.js` | Folder-structure scanner (Node and browser) |
| `browser-library.js` | Browser folder libraries, persisted in IndexedDB |
| `manifest-loader.js` | Load the manifest from the server or the fallback |
| `manifest.js` | Generated fallback manifest; do not edit (`pnpm run manifest`) |
| `bundled-library.js` | Assets that ship with Spinal Board |
| `spine-save-paths.js`, `atlas-page-names.js`, `content-hash.js` | Exact dependency planning and byte hashing for safe saves |
| `browser-save.js` | Browser folder writer with private IndexedDB backups and ZIP file planning |

## Depends on
`src/runtime/` (`normalizeAssetPath`).

## Gotchas
- Spine variant entries are `{ skel, atlas, companion? }`: a skeleton's `<stem>.spinal.json` becomes its `companion` URL (B-030, mounted under `library/` like the others); companions never add items or variants.
- `library-scan.js` and `bundled-library.js` ship unbundled in the desktop app (`package.json` "files"). Keep them free of imports, or add their imports to that list.
- Browser save writes only paths under the chosen directory handle; backups live in a separate browser-private store and are swept at editor start/pagehide. The server uses its own guarded writer; never pass browser paths to it.

## Tests
`tests/e2e/library.spec.js`, `content-folder.spec.js`, `browser.spec.js`
