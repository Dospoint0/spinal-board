/**
 * layers.js: entry of the editor's layers sub-module; the per-sprite layer
 * select, the Layers button and the add-layer field. The list rows are built
 * by ./layers-list.js.
 *
 * INDEX
 *   createLayers          bind the layer controls to the scene; return what main.js calls
 *   populateLayerSelect   fill the inspector's layer select (inside createLayers)
 *   rebuildLayersPanel    redraw the docked layers list (inside createLayers)
 *   wireControls          connect the layer select and the panel controls (inside createLayers)
 *
 * NOTES
 *   Layer data lives in the SceneController; this file only shows and edits it.
 */
import { createLayersList } from "./layers-list.js";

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

  const layersListView = createLayersList({ scene, layersList });

  /** In: none.
   * Out: no return value; redraws the docked layers list (./layers-list.js).
   * Why: main.js calls it after every layer change and after a scene loads. */
  function rebuildLayersPanel() {
    layersListView.rebuild();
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
