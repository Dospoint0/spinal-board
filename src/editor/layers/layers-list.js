/**
 * layers-list.js: the docked layers list (`#layers-list`): one row per layer
 * with rename, move up/down and delete, each followed by its element rows
 * (./element-rows.js).
 *
 * INDEX
 *   createLayersList   bind the list node to the scene; return { rebuild }
 *   rebuild            redraw the rows when their content changed, else refresh their state (inside createLayersList)
 *   redraw             replace every row, keeping focus on the same button (inside createLayersList)
 *   syncStates         refresh element rows' pressed / current state (inside createLayersList)
 *   layerRow           build one layer row (inside createLayersList)
 *
 * NOTES
 *   Layer rows capture their layer and index, so rows are redrawn whenever a
 *   layer or element changes; main.js calls rebuild on every scene event
 *   that can change the list. Flag and selection changes only refresh state,
 *   so the clicked button keeps focus and an open rename form stays open.
 */
import { requestName } from "../name-entry.js";
import { rowButton } from "./row-button.js";
import { elementRow, elementsKey, layerElements, syncElementRow } from "./element-rows.js";

/** In: deps { scene: SceneController; charactersById (Map id -> library entry);
 *   openConfigurer(spriteId, trigger); layersList: the list node }.
 * Out: { rebuild }
 * Why: the list is its own concern; layers.js keeps the select and the wiring. */
export function createLayersList({ scene, charactersById, openConfigurer, layersList }) {
  let shownKey = null;

  /** In: none (reads scene.layers and scene.sprites).
   * Out: no return value; the list matches the scene.
   * Why: called on many scene events; most leave the rows as they are. */
  function rebuild() {
    const key = elementsKey(scene, charactersById);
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
    layersList.innerHTML = "";
    scene.layers.forEach((layer, index) => {
      layersList.appendChild(layerRow(layer, index));
      for (const sprite of layerElements(scene, layer.id)) {
        layersList.appendChild(elementRow(sprite, { scene, charactersById, openConfigurer }));
      }
    });
    if (focusRow && focusClass) {
      layersList.querySelector(`.element-item[data-sprite-id="${CSS.escape(focusRow)}"] .${CSS.escape(focusClass)}`)?.focus();
    }
  }

  /** In: none.
   * Out: no return value; each element row shows its sprite's flags and whether it is active.
   * Why: cheap in-place refresh for lock, visibility and selection changes. */
  function syncStates() {
    for (const row of layersList.querySelectorAll(".element-item")) {
      const sprite = scene.sprites.get(row.dataset.spriteId);
      if (sprite) syncElementRow(row, sprite, scene.activeSpriteId);
    }
  }

  /** In: layer { id, name }, index in the bottom→top stack.
   * Out: the row element (rename, up, down, delete).
   * Why: one place builds a layer row.
   * Side effects: rename opens the in-page name form (../name-entry.js) after the button. */
  function layerRow(layer, index) {
    const row = document.createElement("div");
    row.className = "layer-item";

    const name = rowButton("layer-name", layer.name, "Rename layer");
    name.addEventListener("click", () =>
      requestName(name, "Layer name", layer.name, (n) => scene.renameLayer(layer.id, n))
    );

    const up = rowButton("layer-up", "↑", "Move layer down");
    up.disabled = index === 0;
    up.addEventListener("click", () => scene.reorderLayer(layer.id, index - 1));

    const down = rowButton("layer-down", "↓", "Move layer up");
    down.disabled = index === scene.layers.length - 1;
    down.addEventListener("click", () => scene.reorderLayer(layer.id, index + 1));

    const del = rowButton("layer-delete", "✕", "Delete layer (its sprites move to the bottom layer)");
    del.addEventListener("click", () => scene.removeLayer(layer.id));

    row.append(name, up, down, del);
    return row;
  }

  return { rebuild };
}
