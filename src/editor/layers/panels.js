/**
 * panels.js: the layers list's category panels (B-057): All, Media,
 * Overlays, Models. Indicators at the top switch panels; the list can also be
 * swiped (./swipe.js). Entering a category panel shows only that category
 * (scene.setViewOnly); entering All or leaving a category clears it.
 *
 * INDEX
 *   PANELS         panel ids, their category, indicator icon and accessible name
 *   createPanels   build the indicator strip + category controls; return the panel API
 *   select         switch to a panel by id (inside createPanels)
 *   applyViewOnly  set or clear the category view-only target for a panel change (inside createPanels)
 *   sync           show the current panel and the category flags (inside createPanels)
 *
 * NOTES
 *   The current panel is view state only (not saved; starts on All).
 *   PLACEHOLDER: not designed: indicator look, active-panel marking (only
 *   aria-pressed), panel names, no swipe animation.
 */
import { iconSpan } from "./icons.js";
import { onHorizontalSwipe } from "./swipe.js";
import { createCategoryControls } from "./category-controls.js";

/** Panels in owner order (images/videos, bubbles/drawings, spines/L2D), after All.
 * `category` is the runtime category id (SPRITE_CATEGORIES), null for All. */
export const PANELS = Object.freeze([
  { id: "all", category: null, icon: "grid-3x3", label: "All" },
  { id: "media", category: "media", icon: "image", label: "Media" },
  { id: "overlays", category: "overlays", icon: "message", label: "Overlays" },
  { id: "models", category: "models", icon: "human", label: "Models" },
]);

/** In: deps { scene: SceneController; swipeArea: node swiped between panels; onChange(): redraw the list }.
 * Out: { node, category(), select(id), sync() }: node holds the indicators and category controls;
 *   category() is the current panel's category (null on All).
 * Why: which panel is shown is its own concern; the list only filters by category(). */
export function createPanels({ scene, swipeArea, onChange }) {
  let current = PANELS[0];

  const node = document.createElement("div");
  node.className = "layers-panels"; // PLACEHOLDER: not designed
  const tabs = document.createElement("div");
  tabs.className = "layers-panel-tabs";
  const indicators = PANELS.map((panel) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "layers-panel-tab";
    button.dataset.panel = panel.id;
    button.append(iconSpan(panel.icon, panel.label));
    button.addEventListener("click", () => select(panel.id));
    tabs.append(button);
    return button;
  });
  const controls = createCategoryControls({ scene, getCategory: () => current.category });
  node.append(tabs, controls.node);

  onHorizontalSwipe(swipeArea, (step) => {
    const next = PANELS[PANELS.indexOf(current) + step];
    if (next) select(next.id);
  });

  /** In: panel id ("all" | "media" | "overlays" | "models").
   * Out: no return value; shows that panel.
   * Why: indicator clicks and swipes both land here. Re-selecting the shown panel does nothing.
   * Side effects: may change scene.viewOnly (applyViewOnly); calls onChange. */
  function select(id) {
    const next = PANELS.find((p) => p.id === id);
    if (!next || next === current) return;
    current = next;
    applyViewOnly();
    onChange();
  }

  /** In: none (uses the current panel). Out: no return value.
   * Why: owner (B-057): a category panel defaults to showing only that category;
   *   All, or leaving a category, clears a category view-only. A layer's "only"
   *   is left alone on All. A hidden category stays hidden (its saved flag wins),
   *   so entering it sets no view-only.
   * Side effects: scene.setViewOnly (editor-only, never saved). */
  function applyViewOnly() {
    const cat = current.category;
    if (cat && !scene.categoryFlags[cat].hidden) scene.setViewOnly({ category: cat });
    else if (scene.viewOnly?.category) scene.setViewOnly(null);
  }

  /** In: none. Out: no return value; marks the current indicator and refreshes the category controls.
   * Why: called after every scene event that reaches the layers list. */
  function sync() {
    indicators.forEach((b, i) => b.setAttribute("aria-pressed", String(PANELS[i] === current)));
    controls.sync();
  }

  return { node, category: () => current.category, select, sync };
}
