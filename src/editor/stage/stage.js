/**
 * stage.js: entry of the editor's stage sub-module; edit mode and every
 * direct sprite edit on the stage (pointer, keyboard, scale control).
 *
 * INDEX
 *   createStageInteraction   compose the stage parts; return what main.js calls
 *   setEditMode              turn edit mode on or off (inside createStageInteraction)
 *   isEditMode               whether edit mode is on (inside createStageInteraction)
 *   wireControls             connect the Edit button and the pointer listeners (inside createStageInteraction)
 *
 * NOTES
 *   The parts call each other through `parts`, an object filled right after
 *   they are created; they only look functions up in it when called or wired.
 *   Edit state (editMode, dragState, resizeState, rotateState) lives in `state`, shared by the parts.
 */
import { createSpriteLayout } from "./sprite-layout.js";
import { createEditOverlays } from "./edit-overlays.js";
import { createPointerEditing } from "./pointer-editing.js";
import { createSpriteKeys } from "./sprite-keys.js";
import { createRotateHandle } from "./rotate-handle.js";

/** In: deps {
 *     scene: SceneController; scaleControl: the shared scale slider (../scale-control.js);
 *     getActiveSprite(); getPerspective(): the perspective tool or null (../guide-tools/);
 *     syncControlsToActive(): refresh the inspector after a drag, resize or rotate (../inspector/);
 *     clientToStage(clientX, clientY): pointer -> stage px at any view zoom (../view-zoom/);
 *     elements: { stageContent (#stage-content: overlays go here), stageCanvas, editToggleBtn } }
 * Out: { pinSprite, updateEditOverlays, removeOverlay, setEditMode, isEditMode,
 *   setSpriteScale, handleSpriteKey, wireControls }
 * Why: everything comes in explicitly, so this sub-module never imports main.js. */
export function createStageInteraction(deps) {
  const state = { editMode: false, dragState: null, resizeState: null, rotateState: null };
  const ctx = { ...deps, state };
  const parts = {};
  Object.assign(
    parts,
    createSpriteLayout(ctx, parts),
    createEditOverlays(ctx, parts),
    createPointerEditing(ctx, parts),
    createSpriteKeys(ctx, parts),
    createRotateHandle(ctx, parts)
  );
  const { editToggleBtn } = deps.elements;

  /** In: on (boolean).
   * Out: no return value; updates the Edit button and the overlays.
   * Why: leaving edit mode also cancels any drag, resize or rotate in progress
   *   and clears the rotate cursor. */
  function setEditMode(on) {
    state.editMode = on;
    editToggleBtn.textContent = on ? "Done" : "Edit";
    editToggleBtn.classList.toggle("active", on);
    if (on) {
      parts.updateEditOverlays();
    } else {
      state.dragState = null;
      state.resizeState = null;
      state.rotateState = null;
      parts.updateRotateCursor(null);
      parts.updateEditOverlays();
    }
  }

  /** In: none.
   * Out: true while edit mode is on.
   * Why: main.js refreshes overlays on scene events; ../chrome/ leaves edit mode for preview. */
  function isEditMode() {
    return state.editMode;
  }

  /** In: none (uses deps.elements).
   * Out: no return value; adds the Edit button, stage canvas and window pointer listeners.
   * Why: called from main.js's wireEvents right after the window keydown listener,
   *   where these listeners were added before, so their order is unchanged. */
  function wireControls() {
    editToggleBtn.addEventListener("click", () => setEditMode(!state.editMode));
    parts.wirePointerEditing();
  }

  return {
    pinSprite: parts.pinSprite,
    updateEditOverlays: parts.updateEditOverlays,
    removeOverlay: parts.removeOverlay,
    setEditMode,
    isEditMode,
    setSpriteScale: parts.setSpriteScale,
    handleSpriteKey: parts.handleSpriteKey,
    wireControls,
  };
}
