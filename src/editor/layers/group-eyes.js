/**
 * group-eyes.js: the three-state eyes of layer rows and category panels
 * (B-057, B-060): the state shown from the scene, and the next state on click.
 *
 * INDEX
 *   EYE_PRESSED        eye state -> aria-pressed value
 *   layerEyeState      "visible" | "hidden" | "only" for a layer
 *   cycleLayerEye      visible -> hidden -> only -> visible
 *   categoryEyeState   "only" | "hidden" | "visible" for a category
 *   cycleCategoryEye   only -> hidden -> visible -> only
 *
 * NOTES
 *   States are read from the scene every time (no state of our own), so scene
 *   loads, layer removal and other view-only targets are always shown right.
 *   Hidden is saved (setLayerHidden / setCategoryHidden); "only" is the
 *   editor-only scene.setViewOnly target, never saved. A saved hidden flag
 *   wins over "only" when both apply.
 */

/** Eye state -> aria-pressed: pressed = hidden (like element eyes), "mixed" = only. */
export const EYE_PRESSED = Object.freeze({ visible: "false", hidden: "true", only: "mixed" });

/** In: scene (SceneController), layer record { id, hidden }.
 * Out: "hidden" | "only" | "visible".
 * Why: B-060 layer eye has a third option after visible/hidden. */
export function layerEyeState(scene, layer) {
  if (layer.hidden) return "hidden";
  return scene.viewOnly?.layerId === layer.id ? "only" : "visible";
}

/** In: scene, layer id.
 * Out: no return value; moves the layer's eye to its next state.
 * Why: owner order (B-060): visible -> hidden -> only -> visible.
 * Side effects: scene.setLayerHidden (saved) / scene.setViewOnly (not saved). */
export function cycleLayerEye(scene, layerId) {
  const layer = scene.layers.find((l) => l.id === layerId);
  if (!layer) return;
  const state = layerEyeState(scene, layer);
  if (state === "visible") scene.setLayerHidden(layerId, true);
  else if (state === "hidden") {
    scene.setLayerHidden(layerId, false);
    scene.setViewOnly({ layerId });
  } else scene.setViewOnly(null);
}

/** In: scene, category id ("media" | "models" | "overlays").
 * Out: "hidden" | "only" | "visible".
 * Why: B-057 category eye: only, hidden, or normal view. */
export function categoryEyeState(scene, category) {
  if (scene.categoryFlags[category].hidden) return "hidden";
  return scene.viewOnly?.category === category ? "only" : "visible";
}

/** In: scene, category id.
 * Out: no return value; moves the category's eye to its next state.
 * Why: owner order (B-057): only -> hidden -> visible (normal) -> only.
 * Side effects: scene.setViewOnly (not saved) / scene.setCategoryHidden (saved). */
export function cycleCategoryEye(scene, category) {
  const state = categoryEyeState(scene, category);
  if (state === "only") {
    scene.setViewOnly(null);
    scene.setCategoryHidden(category, true);
  } else if (state === "hidden") scene.setCategoryHidden(category, false);
  else scene.setViewOnly({ category });
}
