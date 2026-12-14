# src/editor/layers/
Responsible for: the layer controls of the editor: the per-sprite layer select (options and its change listener), the Layers button (collapses or expands the docked list, `aria-expanded`), and the layers list rows (rename, move up/down, delete) plus the add-layer field.
Not responsible for: layer data and ordering rules (`SceneController` in `src/runtime/`), choosing the select's value for the active sprite (`../inspector/`), closing the panel on an outside click or in preview (`../chrome/`), depth order within a layer (`../guide-tools/perspective/auto-sizing.js`, using `src/guides/depth-order.js`).
How it works: `main.js` calls `createLayers(deps)` once, before `createInspector` (which fills the select through `populateLayerSelect`) and before the scene emits events. `main.js` calls `populateLayerSelect` and `rebuildLayersPanel` on `layersChanged` and after a scene loads. Every edit goes through public `SceneController` layer methods. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createLayers(deps)` in `layers.js` -> `{ populateLayerSelect, rebuildLayersPanel, wireControls }`
- `deps`: `scene`, `getActiveSprite()`, `elements` (`layerSelect`, `layersPanel`, `layersBtn`, `layersList`, `layersNewName`, `layersAddBtn`)
- `populateLayerSelect` is also handed to `../inspector/` through its deps.

## Files
| File | Holds |
|---|---|
| `layers.js` | `createLayers` factory: layer select, Layers button, add-layer field, control wiring |
| `layers-list.js` | `createLayersList`: the docked list's layer rows (rename, up/down, delete) |

## Depends on
`src/runtime/` (`SceneController`: `layers`, `addLayer`, `removeLayer`, `renameLayer`, `reorderLayer`, `setSpriteLayer`), `../name-entry.js` (`requestName`, the prompt-free rename form).

## Gotchas
- The rename form opens inside the panel row (`trigger.after`), so clicks in it count as inside the panel and do not close it. Renaming to the same name commits nothing.
- The add-layer input's placeholder is also "Layer name"; tests must scope the rename field to the dialog.
- Panel rows capture their layer index when built; `rebuildLayersPanel` must run after every layer change (main.js does this on `layersChanged`).
- The layers list is docked in the right panel below the settings (B-039); it is no longer a popover, so outside clicks do not close it.
- `wireControls` runs at the old "Layer controls" spot in `wireEvents`; it adds listeners only to layer nodes.

## Tests
`tests/e2e/layers.spec.js` (rename through the real panel with `window.prompt` removed: trim, reload, Escape, blank). Other layer behaviour goes through the `window.__spineViewer.layers` hook (`basics.spec.js`, `scenes.spec.js`, `editing.spec.js`, `perspective.spec.js`).
