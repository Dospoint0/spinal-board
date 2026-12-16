/**
 * bubble-editing.js: speech-bubble elements on the stage in Edit mode (B-056):
 * pick a bubble, drag it (`setBubblePlace`) and resize it from its corner handle
 * (`setSpriteBubbleLook` scale), with the selected bubble's edit box. No rotation.
 *
 * INDEX
 *   createBubbleEditing      build this part from the stage context
 *   startBubbleDrag          select the bubble under a stage point and start dragging it
 *   startBubbleResize        internal: the box's handle starts a resize of the selected bubble
 *   continueBubbleEdit       move or resize the bubble being edited
 *   updateBubbleOverlay      place, show or drop the selected bubble's edit box
 *   isBubbleLocked           internal: the bubble's own lock
 *
 * NOTES
 *   PLACEHOLDER: not designed: where a bubble and a sprite overlap, the bubble wins
 *   (bubbles are drawn above every sprite, so the topmost visible thing is picked;
 *   design question open). `bubbleAtPoint` skips hidden and locked bubbles, so a locked
 *   bubble is selected from its layer row only; its box handle then starts nothing.
 *   The box reuses the sprite edit box and handle (`.edit-overlay`, `.edit-resize`)
 *   and follows `scene.bubbleBox` on edits, not per frame. All points are stage px.
 */

/** In: ctx (stage context: scene, state, bubbleSelection, clientToStage, elements.stageContent);
 *   parts (filled by stage.js; read at call time).
 * Out: { startBubbleDrag, continueBubbleEdit, updateBubbleOverlay }
 * Why: bubble picking, its edit box and its drag/resize share the bubble's box geometry. */
export function createBubbleEditing(ctx, parts) {
  const { scene, state, bubbleSelection, clientToStage } = ctx;
  const { stageContent } = ctx.elements;
  let overlay = null; // the selected bubble's edit box, while shown

  /** In: sprite id. Out: true if that sprite's bubble is locked (own flag).
   * Why: the runtime refuses locked placement but not a look change, so resize checks here. */
  function isBubbleLocked(spriteId) {
    return !!scene.sprites.get(spriteId)?.bubble?.locked;
  }

  /** In: p { x, y } in stage px.
   * Out: true when a bubble was picked (selected, and a drag started unless locked).
   * Why: Edit mode picks bubbles before sprites (see NOTES); the drag keeps the offset
   *   between the pointer and the bubble's centre. */
  function startBubbleDrag(p) {
    if (!state.editMode) return false;
    const id = scene.bubbleAtPoint(p.x, p.y);
    if (id === null || !bubbleSelection.select(id)) return false;
    const box = scene.bubbleBox(id);
    if (box && !isBubbleLocked(id)) state.bubbleState = { id, mode: "drag", start: p, startX: box.x, startY: box.y };
    return true;
  }

  /** In: ev (pointerdown on the box's handle). Out: none; starts a resize unless locked.
   * Why: the scale follows the pointer's distance from the bubble's centre (free scale,
   *   clamped by the runtime to BUBBLE_SCALE_RANGE). */
  function startBubbleResize(ev) {
    ev.stopPropagation();
    ev.preventDefault();
    const id = bubbleSelection.selectedId();
    const box = id === null ? null : scene.bubbleBox(id);
    if (!box || isBubbleLocked(id)) return;
    const p = clientToStage(ev.clientX, ev.clientY);
    const startDist = Math.hypot(p.x - box.x, p.y - box.y) || 1;
    const startScale = scene.sprites.get(id).bubble.scale ?? 1;
    state.bubbleState = { id, mode: "resize", cx: box.x, cy: box.y, startDist, startScale };
  }

  /** In: p { x, y } in stage px. Out: none; the bubble moves or scales, its box follows.
   * Why: pointer-editing.js feeds every window pointermove here while a bubble edit runs.
   * Side effects: setBubblePlace / setSpriteBubbleLook persist the scene. */
  function continueBubbleEdit(p) {
    const s = state.bubbleState;
    if (s.mode === "drag") {
      scene.setBubblePlace(s.id, { body: { x: s.startX + p.x - s.start.x, y: s.startY + p.y - s.start.y } });
    } else {
      const dist = Math.hypot(p.x - s.cx, p.y - s.cy) || 1;
      scene.setSpriteBubbleLook(s.id, { scale: s.startScale * (dist / s.startDist) });
    }
    updateBubbleOverlay();
    requestAnimationFrame(updateBubbleOverlay); // the bubble itself follows on the next frame
  }

  /** In: none (reads edit mode, the selection and the bubble's box).
   * Out: none; shows the selected bubble's edit box in Edit mode, else removes it.
   * Why: called with the sprite overlays (selection, edits, scene events). */
  function updateBubbleOverlay() {
    const id = bubbleSelection.selectedId();
    const box = state.editMode && id !== null && !document.body.classList.contains("preview") ? scene.bubbleBox(id) : null;
    if (!box) {
      overlay?.remove();
      overlay = null;
      return;
    }
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.className = "edit-overlay";
      const handle = document.createElement("div");
      handle.className = "edit-resize";
      handle.title = "Drag to resize"; // same wording as the sprite handle
      handle.addEventListener("pointerdown", startBubbleResize);
      overlay.appendChild(handle);
      stageContent.appendChild(overlay);
    }
    overlay.dataset.bubbleId = id;
    overlay.style.left = `${box.x - box.hx}px`;
    overlay.style.top = `${box.y - box.hy}px`;
    overlay.style.width = `${box.hx * 2}px`;
    overlay.style.height = `${box.hy * 2}px`;
  }

  return { startBubbleDrag, continueBubbleEdit, updateBubbleOverlay };
}
