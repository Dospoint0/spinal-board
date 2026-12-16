/**
 * category-controls.js: the eye and lock of the category panel being shown
 * (B-057, B-060). The All panel has none (the node is hidden there).
 *
 * INDEX
 *   createCategoryControls   build the eye + lock node; return { node, sync }
 *
 * NOTES
 *   PLACEHOLDER: not designed: glyphs, titles and the container.
 */
import { rowButton } from "./row-button.js";
import { EYE_PRESSED, categoryEyeState, cycleCategoryEye } from "./group-eyes.js";

/** In: deps { scene: SceneController; getCategory(): category id, or null on the All panel }.
 * Out: { node, sync }: node holds the eye and lock buttons; sync() shows the scene's flags.
 * Why: the controls act on whichever category panel is shown, read at click time.
 * Side effects: the eye cycles only -> hidden -> visible (group-eyes.js); the
 *   lock calls scene.setCategoryLocked (saved). */
export function createCategoryControls({ scene, getCategory }) {
  const node = document.createElement("div");
  node.className = "layers-category";

  // PLACEHOLDER: not designed: glyphs and titles.
  const eye = rowButton("category-eye", "👁", "Category visibility");
  eye.addEventListener("click", () => {
    const cat = getCategory();
    if (cat) cycleCategoryEye(scene, cat);
  });
  const lock = rowButton("category-lock", "🔒", "Lock category");
  lock.addEventListener("click", () => {
    const cat = getCategory();
    if (cat) scene.setCategoryLocked(cat, !scene.categoryFlags[cat].locked);
  });
  node.append(eye, lock);

  /** In: none. Out: no return value; hides the node on All, else sets the eye/lock state.
   * Why: flags change through many paths (scene loads, view-only targets of layers). */
  function sync() {
    const cat = getCategory();
    node.hidden = !cat;
    if (!cat) return;
    const state = categoryEyeState(scene, cat);
    eye.dataset.state = state;
    eye.setAttribute("aria-pressed", EYE_PRESSED[state]);
    eye.setAttribute("aria-label", `Category visibility: ${state}`);
    lock.setAttribute("aria-pressed", String(scene.categoryFlags[cat].locked));
    lock.setAttribute("aria-label", lock.title);
  }

  return { node, sync };
}
