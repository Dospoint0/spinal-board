# src/export/
Responsible for: building a wallpaper package in the browser (static site) as a downloadable ZIP.
Not responsible for: the desktop/server export (`scripts/export-package.mjs`), or what the package runs (`src/wallpaper/`).
How it works: the editor lazy-loads `exportBrowserWallpaper`, which gathers the scene, assets, fonts and uploaded audio, then writes them with the store-only ZIP writer in `browser-export-zip.js`.

## Public interface (other modules may call only these)
- `exportBrowserWallpaper` (browser-export.js)

## Files
| File | Holds |
|---|---|
| `browser-export.js` | Collect scene files and build the package |
| `browser-export-zip.js` | Store-method ZIP writer and archive-path safety check |

## Depends on
`src/runtime/` (audio uploads, bubble fonts), `src/library/` (bundled assets).

## Gotchas
- The ZIP writer has no compression and no ZIP64; it keeps input Blobs and reads them in chunks for CRC-32.

## Tests
`tests/e2e/export.spec.js`, `bundled-export.spec.js`
