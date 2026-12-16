/**
 * layers-list.js: the docked layers list (`#layers-list`): one row per layer
 * (./layer-rows.js), each followed by its element rows (./element-rows.js)
 * of the category panel being shown (B-057; every element on All), and its
 * speech-bubble element rows (./bubble-rows.js; Overlays and All, B-056).
 *
 * INDEX
 *   createLayersList   bind the list node to the scene; return { rebuild }
 *   rebuild            redraw the rows when their content changed, else refresh their state (inside createLayersList)
 *   redraw             replace every row, keeping focus on the same button (inside createLayersList)
 *   appendElementRows  internal: one layer's sprite and bubble rows in draw order (inside createLayersList)
 *   selectSprite       internal: select a sprite itself (not its bubble) from its row (inside createLayersList)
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
import { bubbleRow, bubblesKey, layerBubbles, syncBubbleRow } from "./bubble-rows.js";

/** In: deps { scene: SceneController; charactersById (Map id -> library entry);
 *   openConfigurer(spriteId, trigger); layersList: the list node;
 *   getCategory(): the shown panel's category id, or null for All;
 *   bubbleSelection: { selectedId(), select(spriteId), clear() } (../bubble-selection/) }.
 * Out: { rebuild }
 * Why: the list is its own concern; layers.js keeps the select and the wiring,
 *   ./panels.js which panel is shown. */
export function createLayersList({ scene, charactersById, openConfigurer, layersList, getCategory, bubbleSelection }) {
  let shownKey = null;
  const collapsed = new Set();

  /** In: none (reads scene.layers, scene.sprites, the bubble elements and the shown category).
   * Out: no return value; the list matches the scene.
   * Why: called on many scene events; most leave the rows as they are. */
  function rebuild() {
    const category = getCategory();
    const key = elementsKey(scene, charactersById, category) + bubblesKey(scene, category);
    if (key !== shownKey || !layersList.firstChild) redraw();
    shownKey = key;
    syncStates();
  }

  /** In: none.
   * Out: no return value; replaces every row (layer row, then its elements).
   * Why: rows capture layer indexes; focus moves to the same button in the new rows. */
  function redraw() {
    const focused = layersList.contains(document.activeElement) ? document.activeElement : null;
    const focusItem = focused?.closest(".element-item");
    const focusSelector = focusItem?.dataset.bubbleId
      ? `.bubble-item[data-bubble-id="${CSS.escape(focusItem.dataset.bubbleId)}"]`
      : focusItem && `.element-item[data-sprite-id="${CSS.escape(focusItem.dataset.spriteId)}"]`;
    const focusClass = focused?.className;
    const category = getCategory();
    for (const id of collapsed) if (!scene.layers.some((l) => l.id === id)) collapsed.delete(id);
    layersList.innerHTML = "";
    scene.layers.forEach((layer, index) => {
      layersList.appendChild(layerRow(layer, index, { scene, toggleCollapsed }));
      appendElementRows(layer.id, category);
    });
    if (focusSelector && focusClass) {
      layersList.querySelector(`${focusSelector} .${CSS.escape(focusClass)}`)?.focus();
    }
  }

  /** In: layerId, category (or null for All). Out: no return value; appends the rows.
   * Why: sprites and bubbles share the layer's draw order; on All a bubble row follows
   *   its sprite's row (PLACEHOLDER: not designed: that order), on Overlays only bubbles show. */
  function appendElementRows(layerId, category) {
    const listed = new Set(layerElements(scene, layerId, category));
    const bubbles = layerBubbles(scene, layerId, category);
    const rowDeps = { scene, charactersById, openConfigurer, selectSprite, selectBubble: bubbleSelection.select };
    for (const sprite of layerElements(scene, layerId)) {
      if (listed.has(sprite)) layersList.appendChild(elementRow(sprite, rowDeps));
      const bubble = bubbles.get(sprite.id);
      if (bubble) layersList.appendChild(bubbleRow(bubble, rowDeps));
    }
  }

  /** In: sprite id. Out: none; that sprite is selected, not its bubble.
   * Why: the row name selects the element itself (B-007); a selected bubble must let go. */
  function selectSprite(spriteId) {
    bubbleSelection.clear();
    scene.activateSprite(spriteId);
  }

  /** In: none.
   * Out: no return value; layer rows show collapse / eye / lock, element rows their
   *   sprite's flags, bubble rows their bubble's flags, which one is selected, and
   *   whether its layer is collapsed.
   * Why: cheap in-place refresh for flag, view-only, collapse and selection changes. */
  function syncStates() {
    for (const row of layersList.querySelectorAll(".layer-item:not(.element-item)")) {
      const layer = scene.layers.find((l) => l.id === row.dataset.layerId);
      if (layer) syncLayerRow(row, layer, scene, collapsed.has(layer.id));
    }
    const selectedBubble = bubbleSelection.selectedId();
    const currentSprite = selectedBubble === null ? scene.activeSpriteId : null;
    const bubbles = new Map(scene.bubbleElements().map((e) => [e.spriteId, e]));
    for (const row of layersList.querySelectorAll(".element-item")) {
      if (row.dataset.bubbleId) {
        const element = bubbles.get(row.dataset.bubbleId);
        if (element) syncBubbleRow(row, element, selectedBubble);
      } else {
        const sprite = scene.sprites.get(row.dataset.spriteId);
        if (sprite) syncElementRow(row, sprite, currentSprite);
      }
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
