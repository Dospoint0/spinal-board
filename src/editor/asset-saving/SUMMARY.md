# src/editor/asset-saving/
Responsible for: selecting a save destination and writing edited asset drafts through the trusted desktop writer or browser folder/ZIP fallback.
Not responsible for: editing drafts (`src/viewer/`), defining file formats (`src/runtime/`, `src/library/`), or the server's disk-security policy (`scripts/asset-save.mjs`).
How it works: `createAssetSaving` returns a host adapter passed to the shared configurer's save controls. Desktop calls the token-protected server writer; static browser mode uses folder handles with private backups, or downloads a ZIP when folder access is unavailable.

## Public interface (only `main.js` calls these)
- `createAssetSaving(deps)` -> `{ adapter, initialize }`
- `deps`: `browserMode`, `desktopBridge`, `getLocalLibrary()`, `setLocalLibrary(library)` (the rescanned folder library after an in-place write, B-063).

## Files
| File | Holds |
|---|---|
| `asset-saving.js` | Choose server or browser adapter, destination memory, save/undo/zip calls, folder rescan after in-place writes |

## Depends on
`src/library/browser-save.js`, `src/library/browser-library.js` (`readFolderLibrary`, `prepareBrowserLibrary`), `src/runtime/asset-source.js` (`setLocalAssetSource`), `src/library/content-hash.js`, `src/export/browser-export-zip.js`, Electron preload bridge (`window.spinalBoard`), server `/api/save*` endpoints.

## Gotchas
- B-063 (owner, Option C): after a browser in-place save or its undo the whole folder library is rescanned before the save resolves; the new file snapshots replace the old ones (`setLocalLibrary`, runtime asset source) while the character list stays the same objects. Old `File` snapshots are unreadable once the file is written.
- B-071: because the character list is kept, the rescan copies each Spine variant's `companion` URL from the fresh scan onto the kept variant (set when a save created the `.spinal.json`, removed when an undo deleted it); otherwise later loads of that variant miss the file. Other manifest changes (new or removed assets) are not picked up.
- B-072: the rescan's `setLocalAssetSource` revokes every cached blob URL, also that of a playing folder video. Chromium keeps playing and looping a media element whose blob URL was revoked after it started loading (tested up to a 35 MB 1080p webm by hand), and later loads get a new URL from the fresh snapshot.
- The desktop bridge's write token is obtained per operation and never placed in scene files or localStorage.
- Browser folder backups are private IndexedDB records; they are swept at editor start and best-effort cleared on pagehide.

## Tests
`tests/e2e/asset-saving.spec.js` (browser ZIP/folder and server authorization checks; B-063/B-071 rescan effects), `tests/e2e/desktop.spec.js` (Electron dialog grant).
