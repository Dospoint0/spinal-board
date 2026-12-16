/**
 * rotate-handle.js: rotating the active sprite in edit mode by dragging from
 * just outside a corner of its edit box (Photoshop style, B-031b).
 *
 * INDEX
 *   createRotateHandle   build this part from the stage context
 *   updateRotateCursor   show or clear the rotate cursor for a hovered stage point
 *   startRotate          begin a rotate drag when the point is in a corner zone
 *   continueRotate       set the rotation from the pointer's angle around the box centre
 *   rotateZoneSprite     internal: the active sprite when a stage point is in one of its corner zones
 *   angleAt              internal: a stage point's angle around a centre, in degrees
 *
 * NOTES
 *   The edit box turns with the sprite (edit-overlays.js), so a point is turned
 *   back by the sprite's rotation around the box centre and then compared with
 *   the unrotated box (modelRect): the zones sit where the user sees the corners.
 *   The remove button and the resize handle are elements above the canvas, so
 *   they get the pointer first where they overlap a zone. All points are stage
 *   px (clientToStage), so the zones and angles hold at any view zoom.
 */

// Corner zone, in stage px: between ZONE_MIN and ZONE_MAX outside the corner,
// reaching back up to ZONE_ALONG along each of the two edges that meet there.
const ZONE_MIN = 6;
const ZONE_MAX = 24;
const ZONE_ALONG = 12;
const SNAP_DEGREES = 15; // Shift snaps the rotation to these steps
// PLACEHOLDER: not designed. Rotate-zone cursor, set on the stage canvas.
const ROTATE_CURSOR = "alias";

/** In: ctx (stage context: scene, state, getActiveSprite, elements.stageCanvas);
 *   parts (filled by stage.js; canvasSize and updateEditOverlays are read at call time).
 * Out: { updateRotateCursor, startRotate, continueRotate }
 * Why: the zone test, the hover cursor and the drag share one geometry, so they live together;
 *   pointer-editing.js feeds them the pointer stream. */
export function createRotateHandle(ctx, parts) {
  const { scene, state, getActiveSprite } = ctx;
  const { stageCanvas } = ctx.elements;

  /** In: p { x, y } in stage px.
   * Out: the active sprite if p is in one of its corner zones, else null.
   * Why: only the selected, unlocked (scene.isSpriteLocked, group locks included) sprite
   *   in edit mode can be rotated, not while its bubble is selected; cheap early returns keep idle hover moves free. */
  function rotateZoneSprite(p) {
    if (!state.editMode || ctx.bubbleSelection.selectedId() !== null) return null; // bubbles never rotate (B-056)
    const sprite = getActiveSprite();
    if (!sprite || scene.isSpriteLocked(sprite)) return null;
    const { w, h } = parts.canvasSize();
    const r = sprite.model.modelRect(w, h);
    if (!r) return null;
    const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    // Turn the point back into the unrotated box frame (the overlay turns clockwise).
    const rad = -(sprite.model.rotation || 0) * Math.PI / 180;
    const dx = p.x - cx, dy = p.y - cy;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    // Distance outside the nearest vertical / horizontal edge (negative = inside).
    const ox = Math.abs(lx) - (r.right - r.left) / 2;
    const oy = Math.abs(ly) - (r.bottom - r.top) / 2;
    const out = Math.max(ox, oy);
    return out >= ZONE_MIN && out <= ZONE_MAX && Math.min(ox, oy) >= -ZONE_ALONG ? sprite : null;
  }

  /** In: p { x, y } in stage px, or null to clear.
   * Out: no return value; sets or clears the canvas cursor.
   * Why: the zone is invisible, so the cursor is the only hint that a drag will rotate. */
  function updateRotateCursor(p) {
    const cursor = p && rotateZoneSprite(p) ? ROTATE_CURSOR : "";
    if (stageCanvas.style.cursor !== cursor) stageCanvas.style.cursor = cursor;
  }

  /** In: p { x, y } in stage px of a primary-button pointerdown on the canvas.
   * Out: true if a rotate drag started (state.rotateState), else false.
   * Why: runs before selection so a zone over another sprite rotates the active one. */
  function startRotate(p) {
    const sprite = rotateZoneSprite(p);
    if (!sprite) return false;
    const { w, h } = parts.canvasSize();
    const r = sprite.model.modelRect(w, h);
    const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    state.rotateState = { sprite, cx, cy, startAngle: angleAt(p, cx, cy), startRotation: sprite.model.rotation || 0 };
    return true;
  }

  /** In: p { x, y } in stage px; snap (boolean, Shift held).
   * Out: no return value; rotates the sprite and refreshes its overlay.
   * Why: rotation = start rotation + how far the pointer turned around the box centre;
   *   setSpriteRotation persists, emits settingsApplied and refuses locked sprites. */
  function continueRotate(p, snap) {
    const rs = state.rotateState;
    const degrees = rs.startRotation + angleAt(p, rs.cx, rs.cy) - rs.startAngle;
    const target = snap ? Math.round(degrees / SNAP_DEGREES) * SNAP_DEGREES : degrees;
    if (scene.setSpriteRotation(rs.sprite.id, target)) parts.updateEditOverlays();
  }

  /** In: p { x, y }, centre cx, cy (stage px).
   * Out: angle in degrees, clockwise on screen (stage y points down).
   * Why: matches setSpriteRotation's clockwise degrees. */
  function angleAt(p, cx, cy) {
    return Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI;
  }

  return { updateRotateCursor, startRotate, continueRotate };
}
