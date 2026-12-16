/**
 * bubble-selection.js: which speech-bubble element is selected in the editor
 * (B-056). A selected bubble belongs to the active sprite: selecting one also
 * activates its sprite, and any other selection clears it.
 *
 * INDEX
 *   createBubbleSelection   factory; returns { selectedId, select, clear, sync }
 *     hasElement            internal: the sprite has a bubble element (a bubble with lines)
 *     selectedId            the selected bubble's sprite id, or null
 *     select                select a sprite's bubble element (activates the sprite)
 *     clear                 drop the bubble selection (the sprite stays active)
 *     sync                  drop a selection that no longer matches the scene
 *
 * NOTES
 *   Editor view state only: never saved, never sent to the runtime. A bubble
 *   element exists while its sprite's bubble has lines (`scene.bubbleElements()`).
 */

/** In: deps { scene: SceneController; onChange(): called after the selection changed }.
 * Out: { selectedId, select, clear, sync }.
 * Why: the right panel, the layers list and the stage all need the same answer to
 *   "is the bubble selected, and whose is it?"; one owner keeps them in step. */
export function createBubbleSelection({ scene, onChange }) {
  let selected = null;

  /** In: sprite id. Out: true if that sprite has a bubble element.
   * Why: only bubbles with lines are elements (rows, stage picking). */
  function hasElement(spriteId) {
    return scene.bubbleElements().some((e) => e.spriteId === spriteId);
  }

  /** In: none. Out: the selected bubble's sprite id, or null.
   * Why: read by the panel modes, the inspector, the layers list and the stage. */
  function selectedId() {
    return selected;
  }

  /** In: spriteId. Out: true if that bubble is selected now (false: no bubble element).
   * Why: stage clicks and layer rows select bubbles; the sprite becomes active first,
   *   so its activeChanged handlers already see the bubble as selected.
   * Side effects: scene.activateSprite; onChange when the selection changed. */
  function select(spriteId) {
    if (!hasElement(spriteId)) return false;
    const changed = selected !== spriteId;
    selected = spriteId;
    scene.activateSprite(spriteId);
    if (changed) onChange();
    return true;
  }

  /** In: none. Out: none.
   * Why: selecting the sprite itself (stage or row) leaves the bubble.
   * Side effects: onChange when a bubble was selected. */
  function clear() {
    if (selected === null) return;
    selected = null;
    onChange();
  }

  /** In: none (reads the scene). Out: none.
   * Why: another sprite became active, the sprite left, or its bubble lost its lines.
   * Side effects: onChange when the selection was dropped. */
  function sync() {
    if (selected !== null && (selected !== scene.activeSpriteId || !hasElement(selected))) clear();
  }

  return { selectedId, select, clear, sync };
}
