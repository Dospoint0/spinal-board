# src/editor/scenes/
Responsible for: named scenes (save, load, switch, create, rename, delete, boot/migration), the scene list in the scenes popover, scene-file export/import, and seeding the bundled example and demo scenes.
Not responsible for: the stage snapshot itself (`SceneController` in `src/runtime/`), guide maths (`src/guides/`) and the perspective tool (`../guide-tools/perspective/`), the background menu and bundled backdrop list (`../scene-settings/`), wallpaper export (`src/export/`).
How it works: `main.js` calls `createScenes(deps)` once and keeps the result as `namedScenes`. `named-scenes.js` stores scene records in localStorage (background blobs in IndexedDB via the controller); `scene-files.js` builds on it for JSON files and examples; `scene-list.js` draws the list. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createScenes(deps)` in `scenes.js` -> `{ getCurrentSceneRec, saveCurrentSceneState, switchScene, createNewScene, renameScene, deleteScene, sceneFileObject, addSceneFromFile, openDemoScene, initScenes, loadExamples, wireControls }`
- `deps`: `scene`, `charactersById`, `shared` (get/set `scenesData`, `currentSceneId`, `loadingScene`; owned by `main.js`), `getLibrary()`, `getPerspective()`, `backdrops { prefix, presetNames() }` (`../scene-settings/`), `blobToDataUrl(blob)` (`../blob-data-url.js`, passed by `main.js`), `onSceneLoaded()`, `elements { status, list, panel, toggleBtn, newBtn, exportBtn, importBtn, importInput }`

## Files
| File | Holds |
|---|---|
| `scenes.js` | `createScenes` factory and the scene panel's button wiring |
| `named-scenes.js` | Scene records: storage, switching, create/rename/delete, boot |
| `scene-files.js` | Scene-file export/import, demo scene, bundled examples |
| `scene-list.js` | Named-scene list rows (rename opens `../name-entry.js`) |

## Depends on
`src/runtime/` (`MAX_SPRITES`; the `SceneController` passed in), `src/guides/` (`newScenePerspective`, `normaliseSettings` in `guide-settings.js`; `validGuideSet` in `guide-elements.js`), `../name-entry.js` (`requestName`).

## Gotchas
- `loadingScene` blocks auto-saves while a scene is applied; the picker sub-module also sets it during a transient library switch, which is why it stays in `main.js`.
- `writeScenes` always stores `currentSceneId` as `current`; never set `scenesData.current` directly.
- Examples are seeded once per browser (`spinalBoard.examplesSeeded`); ones whose characters are missing wait for a later boot.
- `main.js` must create the factory before boot (`initScenes`) and before `wireEvents`, after `createSceneSettings` (source of `backdrops`).

## Tests
`tests/e2e/scenes.spec.js`, `editor-controls.spec.js` (rename without a native prompt), `perspective.spec.js` (scene files, examples), `browser.spec.js` (demo scene), mostly through `window.__spineViewer.scenes`.
