# src/editor/asset-saving/
Responsible for: selecting a save destination and writing edited asset drafts through the trusted desktop writer or browser folder/ZIP fallback.
Not responsible for: editing drafts (`src/viewer/`), defining file formats (`src/runtime/`, `src/library/`), or the server's disk-security policy (`scripts/asset-save.mjs`).
How it works: `createAssetSaving` returns a host adapter passed to the shared configurer's save controls. Desktop calls the token-protected server writer; static browser mode uses folder handles with private backups, or downloads a ZIP when folder access is unavailable.

## Public interface (only `main.js` calls these)
- `createAssetSaving(deps)` -> `{ adapter, initialize }`
- `deps`: `browserMode`, `desktopBridge`, `getLocalLibrary()`.

## Files
| File | Holds |
|---|---|
| `asset-saving.js` | Choose server or browser adapter, destination memory, save/undo/zip calls |

## Depends on
`src/library/browser-save.js`, `src/library/content-hash.js`, `src/export/browser-export-zip.js`, Electron preload bridge (`window.spinalBoard`), server `/api/save*` endpoints.

## Gotchas
- The desktop bridge's write token is obtained per operation and never placed in scene files or localStorage.
- Browser folder backups are private IndexedDB records; they are swept at editor start and best-effort cleared on pagehide.

## Tests
`tests/e2e/asset-saving.spec.js` (browser ZIP/folder and server authorization checks), `tests/e2e/desktop.spec.js` (Electron dialog grant).
