/**
 * layer-rows.js: one row of the docked layers list per layer: collapse
 * arrow on the left (B-058), name (rename), eye and lock (B-059, B-060),
 * move up/down and delete.
 *
 * INDEX
 *   layerRow       build one layer row
 *   syncLayerRow   set a row's collapse, eye and lock state from the scene
 *
 * NOTES
 *   PLACEHOLDER: not designed: the arrow, eye and lock glyphs and titles.
 */
import { requestName } from "../name-entry.js";
import { rowButton } from "./row-button.js";
import { EYE_PRESSED, cycleLayerEye, layerEyeState } from "./group-eyes.js";

/** In: layer { id, name }, index in the bottom→top stack, deps { scene, toggleCollapsed(layerId) }.
 * Out: the row element (`.layer-item`, `data-layer-id`): arrow, rename, eye, lock, up, down, delete.
 * Why: one place builds a layer row; it captures the index, so the list is
 *   redrawn after every layer change.
 * Side effects: rename opens the in-page name form (../name-entry.js) after the button. */
export function layerRow(layer, index, { scene, toggleCollapsed }) {
  const row = document.createElement("div");
  row.className = "layer-item";
  row.dataset.layerId = layer.id;

  // PLACEHOLDER: not designed: glyphs and titles of the arrow, eye and lock.
  const collapse = rowButton("layer-collapse", "▾", "Show or hide this layer's elements");
  collapse.addEventListener("click", () => toggleCollapsed(layer.id));

  const name = rowButton("layer-name", layer.name, "Rename layer");
  name.addEventListener("click", () =>
    requestName(name, "Layer name", layer.name, (n) => scene.renameLayer(layer.id, n))
  );

  const eye = rowButton("layer-eye", "👁", "Layer visibility");
  eye.addEventListener("click", () => cycleLayerEye(scene, layer.id));
  const lock = rowButton("layer-lock", "🔒", "Lock layer");
  lock.setAttribute("aria-label", lock.title);
  lock.addEventListener("click", () => {
    const l = scene.layers.find((x) => x.id === layer.id);
    if (l) scene.setLayerLocked(l.id, !l.locked);
  });

  const up = rowButton("layer-up", "↑", "Move layer down");
  up.disabled = index === 0;
  up.addEventListener("click", () => scene.reorderLayer(layer.id, index - 1));

  const down = rowButton("layer-down", "↓", "Move layer up");
  down.disabled = index === scene.layers.length - 1;
  down.addEventListener("click", () => scene.reorderLayer(layer.id, index + 1));

  const del = rowButton("layer-delete", "✕", "Delete layer (its sprites move to the bottom layer)");
  del.addEventListener("click", () => scene.removeLayer(layer.id));

  row.append(collapse, name, eye, lock, up, down, del);
  return row;
}

/** In: row (from layerRow), layer record { id, hidden, locked }, scene, collapsed (bool).
 * Out: no return value; sets the arrow's `aria-expanded`, the eye's state and the lock's `aria-pressed`.
 * Why: flags and collapse change often; updating in place keeps focus on the clicked button. */
export function syncLayerRow(row, layer, scene, collapsed) {
  row.querySelector(".layer-collapse").setAttribute("aria-expanded", String(!collapsed));
  const eye = row.querySelector(".layer-eye");
  const state = layerEyeState(scene, layer);
  eye.dataset.state = state;
  eye.setAttribute("aria-pressed", EYE_PRESSED[state]);
  eye.setAttribute("aria-label", `Layer visibility: ${state}`); // PLACEHOLDER: not designed
  row.querySelector(".layer-lock").setAttribute("aria-pressed", String(!!layer.locked));
}
