/**
 * pointer-editing.js: pointer input on the stage: select and press a sprite,
 * and in edit mode drag, resize or rotate it.
 *
 * INDEX
 *   createPointerEditing   build this part from the stage context
 *   wirePointerEditing     add the stage canvas and window pointer listeners
 *
 * NOTES
 *   The resize itself starts on an overlay handle (edit-overlays.js); this
 *   file continues it on pointermove and ends it on pointerup. Rotation zones,
 *   their cursor and the rotate maths are in rotate-handle.js; this file feeds
 *   them the canvas pointerdown/hover and the window moves.
 *   A locked sprite can be selected, but no drag starts on it.
 *   B-056: in edit mode a press first tries a bubble element (bubble-editing.js),
 *   then a sprite; picking a sprite drops a selected bubble.
 *   Pointer positions become stage px through ctx.clientToStage (view zoom and
 *   scroll included), so drags move sprites by the same stage amount at any zoom.
 */

/** In: ctx (stage context: scene, state, getPerspective, syncControlsToActive,
 *   clientToStage, bubbleSelection, elements.stageCanvas); parts (filled by stage.js; read when wiring).
 * Out: { wirePointerEditing }
 * Why: selection, click animations and drag/resize/rotate share the same pointer stream. */
export function createPointerEditing(ctx, parts) {
  const { scene, state, getPerspective, syncControlsToActive, clientToStage, bubbleSelection } = ctx;
  const { stageCanvas } = ctx.elements;

  /** In: none (parts are complete by now).
   * Out: no return value; adds pointerdown/move/leave on the canvas and pointermove/up/cancel/blur on window.
   * Why: called from stage.js's wireControls at the old spot in wireEvents; keeps the
   *   original listener order (drag end before sprite release). In edit mode a press in
   *   a corner zone of the active sprite rotates it (before any selection); a locked
   *   sprite (scene.isSpriteLocked: own, layer or category lock) is selected but no drag starts. Every position and drag
   *   distance is in stage px (clientToStage), whatever the view zoom. */
  function wirePointerEditing() {
    const { canvasSize, pinSprite, updateEditOverlays, updateRotateCursor, startRotate, continueRotate, startBubbleDrag, continueBubbleEdit } = parts;

    // Clicking a sprite selects it; holding on the sprite plays its click
    // animation. In edit mode, clicking/dragging moves the sprite instead.
    // The stage is one shared canvas, so find the sprite whose model bounds
    // contain the point (topmost wins).
    stageCanvas.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return; // left button / primary touch only
      const p = clientToStage(ev.clientX, ev.clientY);
      if (startRotate(p)) return; // edit mode: a corner zone of the active sprite
      if (startBubbleDrag(p)) return; // edit mode: a bubble element above the sprites (B-056)
      // Edit mode selects by artwork; Preview presses also reach hitboxes that
      // extend past the artwork (B-061).
      const sprite = state.editMode ? scene.spriteAtPoint(p.x, p.y) : scene.spriteForPress(p.x, p.y);
      if (!sprite) return;
      bubbleSelection.clear(); // the sprite itself is selected, not its bubble
      scene.activateSprite(sprite.id);

      if (state.editMode) {
        // A locked sprite is selected (above) but never dragged or pinned.
        if (scene.isSpriteLocked(sprite)) return;
        // Drag the sprite. Pin it first so it keeps its size (and gains an
        // explicit position) rather than shrinking when sprites are added.
        pinSprite(sprite);
        const cfg = sprite.model.layoutConfig;
        const dragState = { sprite, start: p, startX: cfg.x, startY: cfg.y };
        state.dragState = dragState;
        // Auto-sized sprites are dragged by their feet (size follows depth).
        const persp = getPerspective();
        if (persp?.isAutoFor(sprite)) dragState.foot = persp.footOf(sprite);
        return;
      }

      scene.pressSprite(sprite, p.x, p.y);
    });

    // Hover: show the rotate cursor over the active sprite's corner zones (edit mode only).
    stageCanvas.addEventListener("pointermove", (ev) => {
      if (state.dragState || state.resizeState || state.rotateState || state.bubbleState) return;
      updateRotateCursor(state.editMode ? clientToStage(ev.clientX, ev.clientY) : null);
    });
    stageCanvas.addEventListener("pointerleave", () => {
      if (!state.rotateState) updateRotateCursor(null);
    });

    window.addEventListener("pointermove", (ev) => {
      const { dragState, resizeState, rotateState, bubbleState } = state;
      if (!dragState && !resizeState && !rotateState && !bubbleState) return; // idle moves do no work
      const persp = getPerspective();
      const p = clientToStage(ev.clientX, ev.clientY);
      if (bubbleState) {
        continueBubbleEdit(p);
      } else if (rotateState) {
        continueRotate(p, ev.shiftKey);
      } else if (dragState) {
        // The first actual move lifts the sprite to the top of the draw order
        // (unless the perspective stacks sprites by depth instead).
        if (!dragState.front) {
          dragState.front = true;
          if (!persp?.isDepthOrdering()) scene.bringSpriteToFront(dragState.sprite.id);
        }
        const { w, h } = canvasSize();
        if (dragState.foot && persp?.isAutoFor(dragState.sprite)) {
          persp.placeFeet(dragState.sprite, dragState.foot.x + p.x - dragState.start.x, dragState.foot.y + p.y - dragState.start.y);
          updateEditOverlays();
          return;
        }
        dragState.sprite.groundAnchor = null;
        const dx = (p.x - dragState.start.x) / w;
        const dy = (p.y - dragState.start.y) / h;
        dragState.sprite.model.layoutConfig.x = dragState.startX + dx;
        dragState.sprite.model.layoutConfig.y = dragState.startY + dy;
        scene.relayout();
        persp?.applyDepthOrder();
        updateEditOverlays();
      } else if (resizeState?.auto) {
        const dist = Math.hypot(p.x - resizeState.cx, p.y - resizeState.cy) || 1;
        persp.setCharScale(resizeState.sprite, resizeState.startCharScale * (dist / resizeState.startDist), { persist: false });
        updateEditOverlays();
      } else if (resizeState) {
        const { w, h } = canvasSize();
        const r = resizeState.sprite.model.modelRect(w, h);
        if (r) {
          const cx = (r.left + r.right) / 2;
          const cy = (r.top + r.bottom) / 2;
          const dist = Math.hypot(p.x - cx, p.y - cy) || 1;
          // Shrink at most to 0.1× per drag; growing has no limit, like the scale field (B-044).
          const ratio = Math.max(0.1, dist / resizeState.startDist);
          resizeState.sprite.model.layoutConfig.fw = resizeState.startFw * ratio;
          resizeState.sprite.model.layoutConfig.fh = resizeState.startFh * ratio;
          scene.relayout();
          persp?.applyDepthOrder();
          updateEditOverlays();
        }
      }
    });

    const endDrag = () => {
      if (!state.dragState && !state.resizeState && !state.rotateState && !state.bubbleState) return;
      // A rotation was already saved by setSpriteRotation on each move, a bubble edit by
      // setBubblePlace / setSpriteBubbleLook.
      if (state.dragState || state.resizeState) scene.persistStage();
      state.dragState = null;
      state.resizeState = null;
      state.rotateState = null;
      state.bubbleState = null;
      // Refresh the inspector after manual or perspective resizing, or a rotation.
      syncControlsToActive();
      updateEditOverlays();
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    window.addEventListener("blur", endDrag);
    window.addEventListener("pointerup", () => scene.releaseSprite());
    window.addEventListener("pointercancel", () => scene.releaseSprite());
    window.addEventListener("blur", () => scene.releaseSprite());
  }

  return { wirePointerEditing };
}
