# src/editor/export-controls/
Responsible for: the editor's Export and Open folder buttons: packaging the current scene through the dev server (`POST api/export`, then `POST api/export/open`) or, in browser mode, through `src/export/browser-export.js` as a download; status messages for both.
Not responsible for: building packages (`src/export/`, `scripts/` on the server), scene-file export/import (`../scenes/`), choosing the current scene (`../scenes/`).
How it works: `main.js` calls `createExportControls(deps)` once and calls `wireControls()` at the old export spot in `wireEvents`. The current scene record comes from the scenes sub-module; an image/video background travels as base64 (`../blob-data-url.js`). Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createExportControls(deps)` in `export-controls.js` -> `{ wireControls }`
- `deps`: `scene`, `charactersById`, `browserMode`, `getCharacters()`, `getLocalLibrary()` (library state owned by `main.js`), `getCurrentSceneRec()` (`../scenes/`), `elements { exportBtn, openFolderBtn, statusEl }`

## Files
| File | Holds |
|---|---|
| `export-controls.js` | `createExportControls`, `bgBlobInfo`, export and open-folder requests, button wiring |

## Depends on
`src/export/` (`exportBrowserWallpaper` in `browser-export.js`, lazy import in browser mode), dev server endpoints `api/export` and `api/export/open`, `../blob-data-url.js`.

## Gotchas
- In browser mode the Open folder button is hidden, and every sprite's character must be in the connected library (else "Reconnect the library…").
- The Open folder button only works after a server export this session (`lastExportName`).
- A successful export lists omitted companions in the status line when there are any. The warning wording is `PLACEHOLDER: not designed` (B-041).

## Tests
`tests/e2e/export.spec.js`, `browser.spec.js` (browser download), `desktop.spec.js`.
