# electron/
Responsible for: the desktop shell process, local server child lifecycle, native folder dialogs, and the trusted save-folder/token bridge.
Not responsible for: editor UI, asset saving rules (`scripts/asset-save.mjs`), or HTTP route authorization (`scripts/serve.mjs`).
How it works: `main.cjs` generates a random 32-byte hex write token per launch, spawns `scripts/serve.mjs` with `LWPG_WRITE_TOKEN`, and exposes only narrow IPC/preload helpers to the main window. Save-folder grants are obtained by POSTing to the authenticated local route with the same-host `Origin`; the chosen path is remembered in `<userData>/save-folder.json`.

## Public interface (other modules may call only these)
- Main IPC: `library:pick-folder`; trusted main-window-only `save:pick-folder(startDir?) -> {id,path,name}|null`, `save:remembered-folder() -> {id,path,name}|null`, `save:write-token() -> token|null`.
- Preload `window.spinalBoard`: `isDesktop`, `pickFolder(start?)`, `pathForFile(file)`, `pickSaveFolder(start?)`, `rememberedSaveFolder()`, `getWriteToken()`.

## Files
| File | Holds |
|---|---|
| `main.cjs` | Server child lifecycle, write token, native folder dialogs, save-folder grants/persistence |
| `preload.cjs` | Narrow `window.spinalBoard` contextBridge |

## Depends on
`scripts/serve.mjs` (`/api/save/grants`, `/api/save`, `/api/save/undo`) and Electron.

## Gotchas
- IPC handlers accept only `mainWindow.webContents` and its main frame; preload stays sandboxed with context isolation.
- `save-folder.json` stores `{ path }`; invalid/missing paths are cleared and return null. Picking a new folder replaces the stored path only after the server issues a grant.
- Packaged builds must include the new save contract modules (`src/library/spine-save-paths.js`, `src/library/atlas-page-names.js`, `src/runtime/companion-encode.js`) in `package.json` "files" alongside the existing companion decoder/drawing dependencies.

## Tests
Electron coverage is opt-in; see `MAP.md` and `tests/e2e/desktop.spec.js`.
