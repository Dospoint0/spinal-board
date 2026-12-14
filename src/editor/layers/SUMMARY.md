# src/editor/layers/
Responsible for: the layer controls of the editor: the per-sprite layer select (options and its change listener), the Layers button, and the layers panel rows (rename, move up/down, delete) plus the add-layer field.
Not responsible for: layer data and ordering rules (`SceneController` in `src/runtime/`), choosing the select's value for the active sprite (`../inspector/`), closing the panel on an outside click or in preview (`../main.js`), depth order within a layer (`../perspective-ui.js`).
How it works: `main.js` calls `createLayers(deps)` once, before `createInspector` (which fills the select through `populateLayerSelect`) and before the scene emits events. `main.js` calls `populateLayerSelect` and `rebuildLayersPanel` on `layersChanged` and after a scene loads. Every edit goes through public `SceneController` layer methods. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createLayers(deps)` in `layers.js` -> `{ populateLayerSelect, rebuildLayersPanel, wireControls }`
- `deps`: `scene`, `getActiveSprite()`, `elements` (`layerSelect`, `layersPanel`, `layersBtn`, `layersList`, `layersNewName`, `layersAddBtn`)
- `populateLayerSelect` is also handed to `../inspector/` through its deps.

## Files
| File | Holds |
|---|---|
| `layers.js` | `createLayers` factory: layer select, layers panel rows, control wiring |

## Depends on
`src/runtime/` (`SceneController`: `layers`, `addLayer`, `removeLayer`, `renameLayer`, `reorderLayer`, `setSpriteLayer`).

## Gotchas
- Rename still uses `window.prompt`, which Electron does not support, so layer rename does not work on desktop (BACKLOG B-014; `../scenes/scene-list.js` has the prompt-free form).
- Panel rows capture their layer index when built; `rebuildLayersPanel` must run after every layer change (main.js does this on `layersChanged`).
- The Layers button stops click propagation, so the document "click outside closes the panel" listener in `main.js` does not close it right away.
- `wireControls` runs at the old "Layer controls" spot in `wireEvents`; it adds listeners only to layer nodes.

## Tests
No spec clicks the layer controls; layers are covered through the `window.__spineViewer.layers` hook (`basics.spec.js`, `scenes.spec.js`, `editing.spec.js`, `perspective.spec.js`).
