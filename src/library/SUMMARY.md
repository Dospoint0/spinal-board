# src/library/
Responsible for: knowing which models and media are available: scanning a library folder, the bundled sample assets, the generated fallback manifest, and browser-side folder libraries.
Not responsible for: loading or rendering assets (`src/runtime/`), or picker UI and thumbnails (`src/editor/`).
How it works: `library-scan` turns a folder tree into a character manifest. It runs in Node (`scripts/scan-assets.mjs`, local server) and in the browser (`browser-library`, through the File System Access API or dropped folders). `manifest-loader` asks the server first and falls back to the generated `manifest.js`.

## Public interface (other modules may call only these)
- `library-scan.js`: `createLibraryScanner` (also used by `scripts/`)
- `bundled-library.js`: `BUNDLED_CHARACTERS`, `bundledWallpaperAsset` (also used by `scripts/export-package.mjs`)
- `manifest-loader.js`: `loadLibrary`
- `browser-library.js`: `readBrowserLibrary`, `saveBrowserLibrary`, `supportsFolderAccess`, `pickFolderLibrary`, `folderPermission`, `readFolderLibrary`, `libraryFiles`, `droppedLibrary`, `folderSelection`, `droppedSelection`, `prepareBrowserLibrary`

## Files
| File | Holds |
|---|---|
| `library-scan.js` | Folder-structure scanner (Node and browser) |
| `browser-library.js` | Browser folder libraries, persisted in IndexedDB |
| `manifest-loader.js` | Load the manifest from the server or the fallback |
| `manifest.js` | Generated fallback manifest; do not edit (`pnpm run manifest`) |
| `bundled-library.js` | Assets that ship with Spinal Board |

## Depends on
`src/runtime/` (`normalizeAssetPath`).

## Gotchas
- Spine variant entries are `{ skel, atlas, companion? }`: a skeleton's `<stem>.spinal.json` becomes its `companion` URL (B-030, mounted under `library/` like the others); companions never add items or variants.
- `library-scan.js` and `bundled-library.js` ship unbundled in the desktop app (`package.json` "files"). Keep them free of imports, or add their imports to that list.

## Tests
`tests/e2e/library.spec.js`, `content-folder.spec.js`, `browser.spec.js`
