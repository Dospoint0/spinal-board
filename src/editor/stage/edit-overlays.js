/**
 * edit-overlays.js: the boxes drawn over sprites on the stage (remove button,
 * resize handle, perspective warning).
 *
 * INDEX
 *   createEditOverlays   build this part from the stage context
 *   ensureEditOverlay    create a sprite's overlay box once, with its remove and resize controls (resize skips locked sprites)
 *   updateEditOverlays   place, turn, show or drop every sprite's overlay (and the selected bubble's box, bubble-editing.js)
 *   removeOverlay        drop one sprite's overlay (the sprite left the stage)
 */

/** In: ctx (stage context: scene, state, getPerspective, clientToStage, bubbleSelection, elements.stageContent);
 *   parts (filled by stage.js; canvasSize, pinSprite and updateBubbleOverlay are read at call time).
 * Out: { updateEditOverlays, removeOverlay }
 * Why: overlays follow the sprite's rendered rect, so they live next to the edit state. */
export function createEditOverlays(ctx, parts) {
  const { scene, state, getPerspective, clientToStage, bubbleSelection } = ctx;
  const { stageContent } = ctx.elements;

  /** In: sprite on the stage.
   * Out: the sprite's overlay element (created and stored on sprite.overlay once).
   * Why: the resize handle starts a resize (state.resizeState) that pointer-editing.js continues;
   *   on a locked sprite (checked at pointerdown) it starts none. Distances are in stage px
   *   (clientToStage), so the resize is the same at any view zoom. */
  function ensureEditOverlay(sprite) {
    if (sprite.overlay) return sprite.overlay;
    const ov = document.createElement("div");
    ov.className = "edit-overlay";
    ov.dataset.spriteId = sprite.id;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "edit-remove";
    remove.title = "Remove sprite";
    remove.textContent = "×";
    remove.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    remove.addEventListener("click", (ev) => {
      ev.stopPropagation();
      scene.removeSprite(sprite.id);
    });

    const handle = document.createElement("div");
    handle.className = "edit-resize";
    handle.title = "Drag to resize";
    handle.addEventListener("pointerdown", (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      if (scene.isSpriteLocked(sprite)) return; // locked (own or group): the handle starts no resize
      const { w, h } = parts.canvasSize();
      const r = sprite.model.modelRect(w, h);
      if (!r) return;
      const cx = (r.left + r.right) / 2;
      const cy = (r.top + r.bottom) / 2;
      const p = clientToStage(ev.clientX, ev.clientY);
      const dist = Math.hypot(p.x - cx, p.y - cy) || 1;
      parts.pinSprite(sprite); // freeze position + size before resizing
      const cfg = sprite.model.layoutConfig;
      const resizeState = { sprite, startDist: dist, startFw: cfg.fw, startFh: cfg.fh };
      state.resizeState = resizeState;
      if (getPerspective()?.isAutoFor(sprite)) {
        // Auto-sized: the handle edits the character scale (0.1–2). Measure
        // from the starting centre so the growing box doesn't feed back.
        Object.assign(resizeState, { auto: true, cx, cy, startCharScale: sprite.charScale ?? 1 });
      }
    });

    ov.appendChild(remove);
    ov.appendChild(handle);
    stageContent.appendChild(ov); // in stage px, zoomed with the canvas
    sprite.overlay = ov;
    return ov;
  }

  /** In: current stage geometry, selection and perspective warnings from editor state.
   * Out: no return value; updates stage overlays.
   * Why: only the selected sprite (or bubble) gets edit affordances; warning-only boxes require active auto-sizing.
   *   The box turns with the sprite around its centre, so its controls and rotate-handle.js's
   *   corner zones sit at the corners the user sees. Runs on edits and pointer drags, not per frame. */
  function updateEditOverlays() {
    const { w, h } = parts.canvasSize();
    const preview = document.body.classList.contains("preview");
    const persp = getPerspective();
    for (const sprite of scene.sprites.values()) {
      // A selected bubble (B-056) has its own box (bubble-editing.js), not its sprite's.
      const selected = state.editMode && sprite.id === scene.activeSpriteId && bubbleSelection.selectedId() === null;
      const warning = sprite.perspInvalid && persp?.isAutoFor(sprite);
      if (preview || (!selected && !warning)) {
        sprite.overlay?.remove();
        sprite.overlay = null;
        continue;
      }
      const r = sprite.model.modelRect(w, h);
      const ov = ensureEditOverlay(sprite);
      ov.classList.toggle("warning-only", !selected);
      if (!r) {
        ov.style.display = "none";
        continue;
      }
      ov.style.display = "block";
      ov.style.left = `${r.left}px`;
      ov.style.top = `${r.top}px`;
      ov.style.width = `${r.right - r.left}px`;
      ov.style.height = `${r.bottom - r.top}px`;
      const turn = sprite.model.rotation || 0;
      ov.style.transform = turn ? `rotate(${turn}deg)` : "";
      persp?.decorateOverlay(sprite, ov);
    }
    parts.updateBubbleOverlay();
  }

  /** In: sprite that was removed from the scene.
   * Out: no return value; removes its overlay element, if any.
   * Why: main.js calls this on the scene's spriteRemoved event, so no box is left behind. */
  function removeOverlay(sprite) {
    if (sprite.overlay) {
      sprite.overlay.remove();
      sprite.overlay = null;
    }
  }

  return { updateEditOverlays, removeOverlay };
}
