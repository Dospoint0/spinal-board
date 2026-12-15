/**
 * layers-list.js: the docked layers list (`#layers-list`): one row per layer
 * (./layer-rows.js), each followed by its element rows (./element-rows.js)
 * of the category panel being shown (B-057; every element on All).
 *
 * INDEX
 *   createLayersList   bind the list node to the scene; return { rebuild }
 *   rebuild            redraw the rows when their content changed, else refresh their state (inside createLayersList)
 *   redraw             replace every row, keeping focus on the same button (inside createLayersList)
 *   syncStates         refresh rows' collapse / eye / lock / current state (inside createLayersList)
 *   toggleCollapsed    collapse or expand one layer's element rows (inside createLayersList)
 *
 * NOTES
 *   Layer rows capture their layer and index, so rows are redrawn whenever a
 *   layer or element changes; main.js calls rebuild on every scene event
 *   that can change the list. Flag and selection changes only refresh state,
 *   so the clicked button keeps focus and an open rename form stays open.
 *   Collapse (B-058) is view state only (not saved): collapsed layers' element
 *   rows stay in the list with the `hidden` attribute.
 */
import { layerRow, syncLayerRow } from "./layer-rows.js";
import { elementRow, elementsKey, layerElements, syncElementRow } from "./element-rows.js";

/** In: deps { scene: SceneController; charactersById (Map id -> library entry);
 *   openConfigurer(spriteId, trigger); layersList: the list node;
 *   getCategory(): the shown panel's category id, or null for All }.
 * Out: { rebuild }
 * Why: the list is its own concern; layers.js keeps the select and the wiring,
 *   ./panels.js which panel is shown. */
export function createLayersList({ scene, charactersById, openConfigurer, layersList, getCategory }) {
  let shownKey = null;
  const collapsed = new Set();

  /** In: none (reads scene.layers, scene.sprites and the shown category).
   * Out: no return value; the list matches the scene.
   * Why: called on many scene events; most leave the rows as they are. */
  function rebuild() {
    const key = elementsKey(scene, charactersById, getCategory());
    if (key !== shownKey || !layersList.firstChild) redraw();
    shownKey = key;
    syncStates();
  }

  /** In: none.
   * Out: no return value; replaces every row (layer row, then its elements).
   * Why: rows capture layer indexes; focus moves to the same button in the new rows. */
  function redraw() {
    const focused = layersList.contains(document.activeElement) ? document.activeElement : null;
    const focusRow = focused?.closest(".element-item")?.dataset.spriteId;
    const focusClass = focused?.className;
    const category = getCategory();
    for (const id of collapsed) if (!scene.layers.some((l) => l.id === id)) collapsed.delete(id);
    layersList.innerHTML = "";
    scene.layers.forEach((layer, index) => {
      layersList.appendChild(layerRow(layer, index, { scene, toggleCollapsed }));
      for (const sprite of layerElements(scene, layer.id, category)) {
        layersList.appendChild(elementRow(sprite, { scene, charactersById, openConfigurer }));
      }
    });
    if (focusRow && focusClass) {
      layersList.querySelector(`.element-item[data-sprite-id="${CSS.escape(focusRow)}"] .${CSS.escape(focusClass)}`)?.focus();
    }
  }

  /** In: none.
   * Out: no return value; layer rows show collapse / eye / lock, element rows their
   *   sprite's flags, whether it is active, and whether its layer is collapsed.
   * Why: cheap in-place refresh for flag, view-only, collapse and selection changes. */
  function syncStates() {
    for (const row of layersList.querySelectorAll(".layer-item:not(.element-item)")) {
      const layer = scene.layers.find((l) => l.id === row.dataset.layerId);
      if (layer) syncLayerRow(row, layer, scene, collapsed.has(layer.id));
    }
    for (const row of layersList.querySelectorAll(".element-item")) {
      const sprite = scene.sprites.get(row.dataset.spriteId);
      if (sprite) syncElementRow(row, sprite, scene.activeSpriteId);
      row.hidden = collapsed.has(row.dataset.layerId);
    }
  }

  /** In: layer id. Out: no return value; flips that layer's collapse and refreshes the rows.
   * Why: B-058 collapse arrow; view-only, so nothing goes to the scene. */
  function toggleCollapsed(layerId) {
    if (!collapsed.delete(layerId)) collapsed.add(layerId);
    syncStates();
  }

  return { rebuild };
}
