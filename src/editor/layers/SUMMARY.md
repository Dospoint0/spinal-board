# src/editor/layers/
Responsible for: the layer controls of the editor: the per-sprite layer select (options and its change listener), the Layers button (collapses or expands the docked list, `aria-expanded`), and the docked layers list: category panels (B-057: All, Media, Overlays, Models; indicators switch, touch swipes on the list; a category eye only → hidden → normal and a lock), layer rows (collapse arrow, rename, eye visible → hidden → only, lock, move up/down, delete; B-058–B-060), the add-layer field, and under each layer its element rows of the shown panel (B-007, owner D3: type icon and name left; eye, lock, edit right; name click selects) and its speech-bubble element rows (B-056: Overlays and All; eye and lock are the bubble's own flags, name click selects the bubble, edit opens its sprite's configurer).
Not responsible for: layer data, ordering rules and sprite flags (`SceneController` in `src/runtime/`), choosing the select's value for the active sprite (`../inspector/`), closing the panel on an outside click or in preview (`../chrome/`), depth order within a layer (`../guide-tools/perspective/auto-sizing.js`, using `src/guides/depth-order.js`), the asset configurer (B-008; reached through the `openConfigurer` dep), model parts (Spine slots are not listed).
How it works: `main.js` calls `createLayers(deps)` once, before `createInspector` (which fills the select through `populateLayerSelect`) and before the scene emits events. `main.js` calls `populateLayerSelect` on `layersChanged`, and `rebuildLayersPanel` on `layersChanged`, `spriteAdded`, `spriteRemoved`, `activeChanged`, `elementFlagsChanged`, `settingsApplied`, `bubbleElementsChanged`, bubble selection changes and after a scene loads. `layers-list.js` redraws the rows only when the panel, layers or elements (ids, names, kinds, order) changed; otherwise it refreshes `aria-pressed` / `aria-current` / `aria-expanded` / eye `data-state` in place. The current panel and collapsed layers are view state here (not saved); group flags and `viewOnly` are read from the scene every time. Every edit goes through public `SceneController` methods. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createLayers(deps)` in `layers.js` -> `{ populateLayerSelect, rebuildLayersPanel, wireControls }`
- `deps`: `scene`, `getActiveSprite()`, `charactersById` (element names), `openConfigurer(spriteId, trigger)` (Edit opens the shared asset configurer without selecting the row; focus returns to `trigger`), `bubbleSelection` (`selectedId`, `select`, `clear` from `../bubble-selection/`), `elements` (`layerSelect`, `layersPanel`, `layersBtn`, `layersList`, `layersNewName`, `layersAddBtn`)
- `populateLayerSelect` is also handed to `../inspector/` through its deps.

## Files
| File | Holds |
|---|---|
| `layers.js` | `createLayers` factory: layer select, Layers button, add-layer field, control wiring; puts the panel strip above the list |
| `panels.js` | `createPanels`: panel indicators, swipe to switch, category view-only on enter/leave, current category |
| `category-controls.js` | The shown category's eye and lock |
| `group-eyes.js` | Layer and category eye states and click cycles (hidden saved, "only" = `setViewOnly`) |
| `swipe.js` | `onHorizontalSwipe`: horizontal touch drag → ±1 (mouse/pen ignored), swallowing the gesture's click |
| `icons.js` | `iconSpan`: Pixelarticons from `assets/icons/` as a CSS mask over `currentColor`, with `role="img"` and a name |
| `layers-list.js` | `createLayersList`: the docked list: layer rows, each followed by its element rows of the shown category; collapse; redraw vs in-place state refresh |
| `layer-rows.js` | Layer row: collapse arrow, rename, eye, lock, up/down, delete; sync its state |
| `element-rows.js` | Element rows: a layer's sprites (of a category) in draw order, row content key, build one row (type icon), sync its pressed/current state |
| `bubble-rows.js` | Bubble element rows (B-056): a layer's bubble elements (Overlays/All only), row content key, build one row, sync its pressed/current/`data-shown` state |
| `row-button.js` | `rowButton`: the small `type="button"` used by every list row |

## Depends on
`src/runtime/` (`SceneController`: `layers` (records `{ id, name, hidden, locked }`), `sprites`, `activeSpriteId`, `addLayer`, `removeLayer`, `renameLayer`, `reorderLayer`, `setSpriteLayer`, `spriteDrawOrder`, `activateSprite`, `setSpriteHidden`, `setSpriteLocked`, `setLayerHidden/Locked`, `categoryFlags`, `setCategoryHidden/Locked`, `viewOnly`, `setViewOnly`; sprite fields `id`, `characterId`, `kind`, `layer`, `hidden`, `locked`; `group-flags.js` `spriteCategory`), `assets/icons/` (served SVGs), `../name-entry.js` (`requestName`, the prompt-free rename form).

## Gotchas
- The rename form opens inside the panel row (`trigger.after`), so clicks in it count as inside the panel and do not close it. Renaming to the same name commits nothing. A redraw (layer or element change) removes an open form; flag and selection changes do not redraw.
- The add-layer input's placeholder is also "Layer name"; tests must scope the rename field to the dialog.
- Layer rows capture their layer index when built; `rebuildLayersPanel` must run after every layer change (main.js does this on `layersChanged`).
- Element order is `scene.spriteDrawOrder()` (bottom to top, like the layer rows). A drag's bring-to-front and depth re-stacking emit no scene event, so the order shown catches up at the next event that calls `rebuildLayersPanel`.
- Layer rows keep the `.layer-name` class (tests take the first one as the first layer's name) and have `data-layer-id`; element names use `.element-name`. Element rows are `.layer-item.element-item` siblings of the layer rows, with `data-sprite-id` and `data-layer-id`; collapsed ones get the `hidden` attribute (style.css needs `.layer-item[hidden] { display: none }`).
- B-056 bubble rows are `.layer-item.element-item.bubble-item` with `data-bubble-id` (the sprite id; no `data-sprite-id`, so sprite-row selectors never match them). On All a bubble row follows its sprite's row; on Overlays only bubble rows show. `data-shown="false"` marks a bubble that cannot show (own eye, or its sprite effectively hidden); no style uses it yet. While a bubble is selected its row is `aria-current`, not its sprite's row. Sprite-row name clicks go through `selectSprite` (drops the bubble selection).
- The Overlays category's eye/lock and view-only do not reach bubbles yet: the runtime's bubble visibility follows the sprite's own category (see report / runtime gap). Entering Overlays (view-only "only") therefore hides every sprite and so every bubble on the stage.
- Only one `viewOnly` target exists: a layer's "only" replaces a category's and vice versa; eyes just show the scene's current target. Entering a hidden category sets no view-only (its saved hidden flag wins).
- Icon masks load in CORS mode: they work over http (editor, Pages, Electron's local server), not from `file://`.
- The swipe listens on `#layers-list` only (`touch-action: pan-y`) and only for touch pointers (owner 2026-12-15: panels, not a swipe gesture, except on touchscreens); a drag released outside the list does nothing.
- PLACEHOLDER: not designed: type icon names, eye/lock/edit/arrow glyphs and all titles (`element-rows.js`, `layer-rows.js`, `bubble-rows.js`, `category-controls.js`), the bubble row name "Speech bubble" and its place after the sprite row on All, panel indicators and names, active-panel marking (aria-pressed only), no swipe animation (`panels.js`), and the two layer-list CSS blocks in `style.css`.
- The layers list is docked in the right panel below the settings (B-039); it is no longer a popover, so outside clicks do not close it.
- `wireControls` runs at the old "Layer controls" spot in `wireEvents`; it adds listeners only to layer nodes.

## Tests
`tests/e2e/layers.spec.js` (rename through the real panel with `window.prompt` removed: trim, reload, Escape, blank), `tests/e2e/layers-elements.spec.js` (element rows: placement, type icons, select, eye and lock with reload, layer move and removal), `tests/e2e/layers-panels.spec.js` (B-057–B-060: indicators, touch swipe (mouse drag ignored), per-panel elements, category eye/lock, collapse, layer eye/lock), `tests/e2e/bubble-panel.spec.js` (B-056 bubble rows: All/Overlays/Models, select, eye/lock with reload, hidden with the sprite, layer move, removal). Other layer behaviour goes through the `window.__spineViewer.layers` hook (`basics.spec.js`, `scenes.spec.js`, `editing.spec.js`, `perspective.spec.js`).
