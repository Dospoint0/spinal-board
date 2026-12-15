# src/editor/layers/
Responsible for: the layer controls of the editor: the per-sprite layer select (options and its change listener), the Layers button (collapses or expands the docked list, `aria-expanded`), and the docked layers list: layer rows (rename, move up/down, delete), the add-layer field, and under each layer its element rows (B-007, owner D3: type mark and name left; eye, lock, edit right; name click selects).
Not responsible for: layer data, ordering rules and sprite flags (`SceneController` in `src/runtime/`), choosing the select's value for the active sprite (`../inspector/`), closing the panel on an outside click or in preview (`../chrome/`), depth order within a layer (`../guide-tools/perspective/auto-sizing.js`, using `src/guides/depth-order.js`), the asset configurer (B-008; reached through the `openConfigurer` dep), model parts (Spine slots are not listed).
How it works: `main.js` calls `createLayers(deps)` once, before `createInspector` (which fills the select through `populateLayerSelect`) and before the scene emits events. `main.js` calls `populateLayerSelect` on `layersChanged`, and `rebuildLayersPanel` on `layersChanged`, `spriteAdded`, `spriteRemoved`, `activeChanged`, `elementFlagsChanged`, `settingsApplied` and after a scene loads. `layers-list.js` redraws the rows only when layers or elements (ids, names, kinds, order) changed; otherwise it refreshes `aria-pressed` / `aria-current` in place. Every edit goes through public `SceneController` methods. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createLayers(deps)` in `layers.js` -> `{ populateLayerSelect, rebuildLayersPanel, wireControls }`
- `deps`: `scene`, `getActiveSprite()`, `charactersById` (element names), `openConfigurer(spriteId, trigger)` (Edit opens the shared asset configurer without selecting the row; focus returns to `trigger`), `elements` (`layerSelect`, `layersPanel`, `layersBtn`, `layersList`, `layersNewName`, `layersAddBtn`)
- `populateLayerSelect` is also handed to `../inspector/` through its deps.

## Files
| File | Holds |
|---|---|
| `layers.js` | `createLayers` factory: layer select, Layers button, add-layer field, control wiring |
| `layers-list.js` | `createLayersList`: the docked list: layer rows (rename, up/down, delete), each followed by its element rows; redraw vs in-place state refresh |
| `element-rows.js` | Element rows: a layer's sprites in draw order, row content key, build one row, sync its pressed/current state |
| `row-button.js` | `rowButton`: the small `type="button"` used by every list row |

## Depends on
`src/runtime/` (`SceneController`: `layers`, `sprites`, `activeSpriteId`, `addLayer`, `removeLayer`, `renameLayer`, `reorderLayer`, `setSpriteLayer`, `spriteDrawOrder`, `activateSprite`, `setSpriteHidden`, `setSpriteLocked`; sprite fields `id`, `characterId`, `kind`, `layer`, `hidden`, `locked`), `../name-entry.js` (`requestName`, the prompt-free rename form).

## Gotchas
- The rename form opens inside the panel row (`trigger.after`), so clicks in it count as inside the panel and do not close it. Renaming to the same name commits nothing. A redraw (layer or element change) removes an open form; flag and selection changes do not redraw.
- The add-layer input's placeholder is also "Layer name"; tests must scope the rename field to the dialog.
- Layer rows capture their layer index when built; `rebuildLayersPanel` must run after every layer change (main.js does this on `layersChanged`).
- Element order is `scene.spriteDrawOrder()` (bottom to top, like the layer rows). A drag's bring-to-front and depth re-stacking emit no scene event, so the order shown catches up at the next event that calls `rebuildLayersPanel`.
- Layer rows keep the `.layer-name` class (tests take the first one as the first layer's name); element names use `.element-name`. Element rows are `.layer-item.element-item` siblings of the layer rows, with `data-sprite-id` and `data-layer-id`.
- PLACEHOLDER: not designed: element type marks, eye/lock/edit glyphs and all element titles (`element-rows.js`), and the element-row CSS block in `style.css`.
- The layers list is docked in the right panel below the settings (B-039); it is no longer a popover, so outside clicks do not close it.
- `wireControls` runs at the old "Layer controls" spot in `wireEvents`; it adds listeners only to layer nodes.

## Tests
`tests/e2e/layers.spec.js` (rename through the real panel with `window.prompt` removed: trim, reload, Escape, blank), `tests/e2e/layers-elements.spec.js` (element rows: placement, select, eye and lock with reload, layer move and removal). Other layer behaviour goes through the `window.__spineViewer.layers` hook (`basics.spec.js`, `scenes.spec.js`, `editing.spec.js`, `perspective.spec.js`).
