/**
 * layers-list.js: the docked layers list (`#layers-list`): one row per layer
 * with rename, move up/down and delete.
 *
 * INDEX
 *   createLayersList   bind the list node to the scene; return { rebuild }
 *   rebuild            redraw every row from scene.layers (inside createLayersList)
 *   layerRow           build one layer row (inside createLayersList)
 *   rowButton          build one small row button (internal)
 *
 * NOTES
 *   Rows capture their layer and index, so the list is redrawn after every
 *   layer change (main.js calls rebuild on layersChanged).
 */
import { requestName } from "../name-entry.js";

/** In: deps { scene: SceneController; layersList: the list node }.
 * Out: { rebuild }
 * Why: the list is its own concern; layers.js keeps the select and the wiring. */
export function createLayersList({ scene, layersList }) {
  /** In: none (reads scene.layers).
   * Out: no return value; replaces the list's rows.
   * Why: rows capture their layer and index, so they are redrawn on every change. */
  function rebuild() {
    layersList.innerHTML = "";
    scene.layers.forEach((layer, index) => layersList.appendChild(layerRow(layer, index)));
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

/** In: className, text, title (strings).
 * Out: a `type="button"` element.
 * Why: every list button is built the same way. */
function rowButton(className, text, title) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = text;
  button.title = title;
  return button;
}
