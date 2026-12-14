/**
 * pointer-editing.js: pointer input on the stage: select and press a sprite,
 * and in edit mode drag or resize it.
 *
 * INDEX
 *   createPointerEditing   build this part from the stage context
 *   wirePointerEditing     add the stage canvas and window pointer listeners
 *
 * NOTES
 *   The resize itself starts on an overlay handle (edit-overlays.js); this
 *   file continues it on pointermove and ends it on pointerup.
 *   A locked sprite can be selected, but no drag starts on it.
 */

/** In: ctx (stage context: scene, state, getPerspective, syncControlsToActive,
 *   elements.stageCanvas); parts (filled by stage.js; read when wiring).
 * Out: { wirePointerEditing }
 * Why: selection, click animations and drag/resize share the same pointer stream. */
export function createPointerEditing(ctx, parts) {
  const { scene, state, getPerspective, syncControlsToActive } = ctx;
  const { stageCanvas } = ctx.elements;

  /** In: none (parts are complete by now).
   * Out: no return value; adds pointerdown on the canvas and pointermove/up/cancel/blur on window.
   * Why: called from stage.js's wireControls at the old spot in wireEvents; keeps the
   *   original listener order (drag end before sprite release). In edit mode a locked
   *   sprite (sprite.locked) is selected but no drag starts. */
  function wirePointerEditing() {
    const { canvasSize, pinSprite, updateEditOverlays } = parts;

    // Clicking a sprite selects it; holding on the sprite plays its click
    // animation. In edit mode, clicking/dragging moves the sprite instead.
    // The stage is one shared canvas, so find the sprite whose model bounds
    // contain the point (topmost wins).
    stageCanvas.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return; // left button / primary touch only
      const rect = stageCanvas.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      const sprite = scene.spriteAtPoint(x, y);
      if (!sprite) return;
      scene.activateSprite(sprite.id);

      if (state.editMode) {
        // A locked sprite is selected (above) but never dragged or pinned.
        if (sprite.locked) return;
        // Drag the sprite. Pin it first so it keeps its size (and gains an
        // explicit position) rather than shrinking when sprites are added.
        pinSprite(sprite);
        const cfg = sprite.model.layoutConfig;
        const dragState = { sprite, sx: ev.clientX, sy: ev.clientY, startX: cfg.x, startY: cfg.y };
        state.dragState = dragState;
        // Auto-sized sprites are dragged by their feet (size follows depth).
        const persp = getPerspective();
        if (persp?.isAutoFor(sprite)) dragState.foot = persp.footOf(sprite);
        return;
      }

      scene.pressSprite(sprite);
    });

    window.addEventListener("pointermove", (ev) => {
      const { dragState, resizeState } = state;
      if (!dragState && !resizeState) return; // idle moves do no work
      const persp = getPerspective();
      if (dragState) {
        // The first actual move lifts the sprite to the top of the draw order
        // (unless the perspective stacks sprites by depth instead).
        if (!dragState.front) {
          dragState.front = true;
          if (!persp?.isDepthOrdering()) scene.stageRenderer.bringToFront(dragState.sprite.model);
        }
        const { w, h } = canvasSize();
        if (dragState.foot && persp?.isAutoFor(dragState.sprite)) {
          persp.placeFeet(dragState.sprite, dragState.foot.x + ev.clientX - dragState.sx, dragState.foot.y + ev.clientY - dragState.sy);
          updateEditOverlays();
          return;
        }
        // A mirrored sprite renders at (canvas - camera centre), so its camera
        // must move opposite the mouse for the sprite to follow the pointer.
        const dirX = dragState.sprite.model.mirror ? -1 : 1;
        dragState.sprite.groundAnchor = null;
        const dx = ((ev.clientX - dragState.sx) / w) * dirX;
        const dy = (ev.clientY - dragState.sy) / h;
        dragState.sprite.model.layoutConfig.x = dragState.startX + dx;
        dragState.sprite.model.layoutConfig.y = dragState.startY + dy;
        scene.stageRenderer.resize();
        persp?.applyDepthOrder();
        updateEditOverlays();
      } else if (resizeState?.auto) {
        const dist = Math.hypot(ev.clientX - resizeState.cx, ev.clientY - resizeState.cy) || 1;
        persp.setCharScale(resizeState.sprite, resizeState.startCharScale * (dist / resizeState.startDist), { persist: false });
        updateEditOverlays();
      } else if (resizeState) {
        const { w, h } = canvasSize();
        const r = resizeState.sprite.model.modelRect(w, h);
        if (r) {
          const cx = (r.left + r.right) / 2;
          const cy = (r.top + r.bottom) / 2;
          const dist = Math.hypot(ev.clientX - cx, ev.clientY - cy) || 1;
          const ratio = Math.min(5, Math.max(0.1, dist / resizeState.startDist));
          resizeState.sprite.model.layoutConfig.fw = resizeState.startFw * ratio;
          resizeState.sprite.model.layoutConfig.fh = resizeState.startFh * ratio;
          scene.stageRenderer.resize();
          persp?.applyDepthOrder();
          updateEditOverlays();
        }
      }
    });

    const endDrag = () => {
      if (state.dragState || state.resizeState) {
        state.dragState = null;
        state.resizeState = null;
        scene.persistStage();
        // Refresh the inspector after either manual or perspective resizing.
        syncControlsToActive();
        updateEditOverlays();
      }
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
