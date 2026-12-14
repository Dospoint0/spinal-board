/**
 * layers.js: entry of the editor's layers sub-module; the per-sprite layer
 * select and the layer management panel (add, rename, reorder, delete).
 *
 * INDEX
 *   createLayers          bind the layer controls to the scene; return what main.js calls
 *   populateLayerSelect   fill the inspector's layer select (inside createLayers)
 *   rebuildLayersPanel    redraw the layers panel rows (inside createLayers)
 *   wireControls          connect the layer select and the panel controls (inside createLayers)
 *
 * NOTES
 *   Layer data lives in the SceneController; this file only shows and edits it.
 *   Rename uses the in-page form from ../name-entry.js (no window.prompt).
 */
import { requestName } from "../name-entry.js";

/** In: deps {
 *     scene: SceneController; getActiveSprite(): the active sprite or null;
 *     elements: { layerSelect, layersPanel, layersBtn, layersList, layersNewName, layersAddBtn } }
 * Out: { populateLayerSelect, rebuildLayersPanel, wireControls }
 * Why: everything comes in explicitly, so this sub-module never imports main.js. */
export function createLayers(deps) {
  const { scene, getActiveSprite } = deps;
  const { layerSelect, layersPanel, layersBtn, layersList, layersNewName, layersAddBtn } = deps.elements;

  /** In: none (reads scene.layers).
   * Out: no return value; replaces the layer select's options.
   * Why: the select must list the current layers; the inspector picks the value. */
  function populateLayerSelect() {
    layerSelect.innerHTML = "";
    for (const l of scene.layers) {
      const opt = document.createElement("option");
      opt.value = l.id;
      opt.textContent = l.name;
      layerSelect.appendChild(opt);
    }
  }

  /** In: none (reads scene.layers).
   * Out: no return value; rebuilds one row per layer (rename, up, down, delete).
   * Why: rows capture their layer and index, so they are redrawn on every change.
   * Side effects: rename opens the in-page name form (../name-entry.js) after the button. */
  function rebuildLayersPanel() {
    layersList.innerHTML = "";
    scene.layers.forEach((layer, index) => {
      const row = document.createElement("div");
      row.className = "layer-item";

      const name = document.createElement("button");
      name.type = "button";
      name.className = "layer-name";
      name.textContent = layer.name;
      name.title = "Rename layer";
      name.addEventListener("click", () =>
        requestName(name, "Layer name", layer.name, (n) => scene.renameLayer(layer.id, n))
      );

      const up = document.createElement("button");
      up.type = "button";
      up.className = "layer-up";
      up.textContent = "↑";
      up.title = "Move layer down";
      up.disabled = index === 0;
      up.addEventListener("click", () => scene.reorderLayer(layer.id, index - 1));

      const down = document.createElement("button");
      down.type = "button";
      down.className = "layer-down";
      down.textContent = "↓";
      down.title = "Move layer up";
      down.disabled = index === scene.layers.length - 1;
      down.addEventListener("click", () => scene.reorderLayer(layer.id, index + 1));

      const del = document.createElement("button");
      del.type = "button";
      del.className = "layer-delete";
      del.textContent = "✕";
      del.title = "Delete layer (its sprites move to the bottom layer)";
      del.addEventListener("click", () => scene.removeLayer(layer.id));

      row.appendChild(name);
      row.appendChild(up);
      row.appendChild(down);
      row.appendChild(del);
      layersList.appendChild(row);
    });
  }

  /** In: none (uses deps.elements).
   * Out: no return value; adds the layer select, Layers button and add-layer listeners.
   * Why: called from main.js's wireEvents at the old "Layer controls" spot; all
   *   listeners target layer nodes. The list is docked in the right panel (B-039),
   *   so the Layers button collapses or expands it instead of opening a popover. */
  function wireControls() {
    layerSelect.addEventListener("change", () => {
      const sprite = getActiveSprite();
      if (!sprite) return;
      scene.setSpriteLayer(sprite.id, layerSelect.value);
    });
    layersBtn.setAttribute("aria-expanded", String(!layersPanel.classList.contains("hidden")));
    layersBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      rebuildLayersPanel();
      const hidden = layersPanel.classList.toggle("hidden");
      layersBtn.setAttribute("aria-expanded", String(!hidden));
    });
    layersAddBtn.addEventListener("click", () => {
      const name = layersNewName.value.trim();
      if (!name) return;
      scene.addLayer(name);
      layersNewName.value = "";
    });
    layersNewName.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") layersAddBtn.click();
    });
  }

  return { populateLayerSelect, rebuildLayersPanel, wireControls };
}
