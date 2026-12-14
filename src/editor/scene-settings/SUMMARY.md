# src/editor/scene-settings/
Responsible for: footer controls for scene-wide settings: the background menu (colours, custom colour, image/video file, bundled backdrops), the list of bundled backdrop presets offered in that menu, and the master audio volume slider's listener and value after a scene loads.
Not responsible for: applying and persisting backgrounds (`SceneController.applyBackground`/`applyBgImage` in `src/runtime/`), saving the scene record on a background change (`bgChanged` subscription in `../main.js` calls `../scenes/`), guide defaults per backdrop (`../guide-tools/perspective/`).
How it works: `main.js` calls `createSceneSettings(deps)` first among the factories, so `backdrops` can be handed to guide tools and scenes. On `bgChanged` `main.js` calls `syncBackgroundControls`; after a scene loads it calls `syncVolumeControl`. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createSceneSettings(deps)` in `scene-settings.js` -> `{ backdrops: { prefix, presetNames() }, syncBackgroundControls, syncVolumeControl, wireVolumeControl, wireBackgroundControls }`
- `deps`: `scene`, `getCurrentSceneId()` (owned by `main.js`), `elements { backgroundSelect, backgroundColorInput, backgroundFile, audioVolumeRange, statusEl }`
- `backdrops` goes to `../scenes/` as is and `backdrops.presetNames` to `../guide-tools/`.

## Files
| File | Holds |
|---|---|
| `scene-settings.js` | `createSceneSettings` factory, volume slider sync and wiring |
| `background-controls.js` | Background menu, colour and file inputs, bundled backdrops (`ANIME_BACKDROP_PREFIX`) |

## Depends on
`src/runtime/` (`SceneController`: `bgMode`, `bgColor`, `bgImageBlob`, `applyBackground`, `applyBgImage`, `audioVolume`, `persistStage`), bundled files under `assets/img/backgrounds/`.

## Gotchas
- Bundled backdrops are menu options with values `anime:<file name>`; the file list comes from the menu markup itself.
- A bundled backdrop is fetched asynchronously; if the scene or menu changed meanwhile, it is dropped.
- "Image / Video…" reverts the menu right away and opens the file input; the menu changes when the scene reports `bgChanged`.
- `../inspector/` also writes the volume slider's value when the active sprite changes.

## Tests
`tests/e2e/editing.spec.js` (colour, image, video), `scenes.spec.js`, `perspective.spec.js` (bundled backdrops), `editor-controls.spec.js`, `export.spec.js`. No test covers the volume slider.
