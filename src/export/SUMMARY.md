# src/export/
Responsible for: building a wallpaper package in the browser (static site) as a downloadable ZIP.
Not responsible for: the desktop/server export (`scripts/export-package.mjs`), or what the package runs (`src/wallpaper/`).
How it works: the editor lazy-loads `exportBrowserWallpaper`, which gathers the scene, assets, fonts and uploaded audio, then writes them with the store-only ZIP writer in `browser-export-zip.js`.

## Public interface (other modules may call only these)
- `exportBrowserWallpaper` (browser-export.js): ZIP Blob and download metadata, including `omittedCompanions: [{ path, reason }]`.
- `storedZip(Map<string, Blob>) -> Promise<Blob>` (browser-export-zip.js): store-only ZIP with archive-path validation (used by the editor's edited-asset ZIP fallback).

## Files
| File | Holds |
|---|---|
| `browser-export.js` | Collect scene files and build the package |
| `browser-export-zip.js` | Store-method ZIP writer and archive-path safety check |

## Depends on
`src/runtime/` (audio uploads, bubble fonts, companion decoder), `src/library/` (bundled assets).

## Gotchas
- The final packaged registry drives both the HTML's Spine script tags and the ZIP's runtimes and licenses: all versions for any Spine entry, only 4.1.56 for media-only compositing (PNG, GIF, video, Live2D), and none for an empty registry.
- Validate a Spine variant's companion before adding it. Keep usable bytes and the packaged `companion` URL; report unreadable, oversized or invalid files without dropping the skeleton (B-041). The bytes are copied unchanged, so a companion `crop` (B-078) travels with them; per-sprite `spineEdits` crops travel in the scene.
- The ZIP writer has no compression and no ZIP64; it keeps input Blobs and reads them in chunks for CRC-32.
- Sprite snapshots are copied as saved, so bubble look and eye/lock fields (B-056) travel unchanged; the packaged runtime applies the look and ignores eye/lock, including the Overlays category flags (B-089), because it runs without `applyHidden`.

## Tests
`tests/e2e/export.spec.js`, `bundled-export.spec.js`, `browser.spec.js`, `companion.spec.js`, `bubble-elements.spec.js` (bubble look in a package)
