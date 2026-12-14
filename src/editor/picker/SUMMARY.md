# src/editor/picker/
Responsible for: the library picker window (folder tabs, search, cards, open/close, "add" vs "change" mode), card previews, the library bar (current folder, skipped files, status line, path entry), switching the library (desktop dialog, typed path, browser folder, folder drop), and the boot steps that pick the library.
Not responsible for: what a pick does to the stage (`changeActiveSpriteCharacter`, `toggleSprite` in `../sprites/`), the empty-stage card (`../sprites/`), the Add character and Character buttons (`../sprites/`), library scanning (`src/library/`), scenes (`../scenes/`).
How it works: `main.js` runs `applyPersistedContentRoot` and `restoreBrowserLibrary` (from `library-boot.js`) at boot, then calls `createPicker(deps)` once and keeps the result as `libraryPicker`. `picker.js` builds four parts (previews, view, library bar, library switch) that call each other through one `parts` object. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `library-boot.js`: `applyPersistedContentRoot()`, `restoreBrowserLibrary()`, `libraryCharacters(library, browserMode)`, `LIBRARY_SWITCHED_KEY`
- `createPicker(deps)` in `picker.js` -> `{ openPicker, closePicker, refreshPickerCells, fitPickerStrips, buildPicker, chooseLibraryFolder, reconnectActions, thumbnailer, wireControls }`
- `deps`: `scene`, `charactersById`, `browserMode`, `shared` (get/set `LIBRARY`, `CHARACTERS`, `localLibrary`, `folderNeedsPermission`, `libraryRestoreError`, `loadingScene`; owned by `main.js`), `scenes { saveCurrentSceneState, getCurrentSceneRec }`, `changeActiveSpriteCharacter(id)`, `toggleSprite(id)`, `rebuildStageEmpty()` (`../sprites/`, late-bound), `elements` (picker and library-bar nodes, `dropOverlay`, `status`)

## Files
| File | Holds |
|---|---|
| `picker.js` | `createPicker` factory and the picker's control wiring |
| `picker-view.js` | Picker window state: folders, search, card visibility, open/close, mode |
| `picker-cards.js` | Asset card and folder button DOM |
| `folder-tree.js` | Folder tree built from each asset's library path (no DOM) |
| `previews.js` | Viewport-driven preview scheduling and card thumbnails |
| `thumbnailer.js`, `custom-thumbnailer.js`, `preview-queue.js` | Spine previews, image/GIF/video previews, their shared serial queue |
| `library-bar.js` | Library bar, status line, path entry, empty-library message |
| `library-switch.js` | Choose, switch, reconnect and in-tab (unsaved) libraries |
| `folder-drop.js` | Drop a folder on the window to switch library |
| `library-boot.js` | Boot steps: remembered content folder, browser library restore, asset list |

## Depends on
`src/runtime/` (`assetUrl`, `setLocalAssetSource`, `SpinePlayer`, `defaultVariant`), `src/library/` (`browser-library.js` functions, `BUNDLED_CHARACTERS`), server endpoints `api/content`, `api/content/preview`.

## Gotchas
- `library-boot.js` functions run before `createPicker` exists (top-level awaits in `main.js`); keep their order: content root, manifest, browser library.
- A library too large to save (`QuotaExceededError`) is mounted in this tab only (`useTransientLibrary`); it sets `loadingScene` so scene auto-saves skip the swap.
- `thumbnailer.js` calls `SpinePlayer` private methods (`_render`, `_disposeModel`).
- `window.__spineViewer.thumbnailer` is the instance returned here; picker tests read its queue.

## Tests
`tests/e2e/picker.spec.js` (also imports `preview-queue.js` directly); library switching in `content-folder.spec.js`, `library.spec.js`, `browser.spec.js`, `desktop.spec.js` (Electron run only).
