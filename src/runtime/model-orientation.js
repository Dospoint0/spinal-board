/**
 * model-orientation.js: apply orientation around a model's fitted body centre.
 * INDEX
 *   spriteTurn           normalise an angle and cache its trigonometry
 *   orientCamera         set the model camera from its unrotated placement
 *   rotateStagePoint     convert between turned and unturned stage positions
 */

/** In: finite degrees, clockwise in stage coordinates.
 * Out: null for a full turn or { degrees, cos, sin } in [-180, 180).
 * Why: persisted angles are canonical and matrix/point transforms share the same values. */
export function spriteTurn(degrees) {
  let angle = degrees % 360;
  if (angle >= 180) angle -= 360;
  if (angle < -180) angle += 360;
  if (!angle) return null;
  const radians = angle * Math.PI / 180;
  return { degrees: angle, cos: Math.cos(radians), sin: Math.sin(radians) };
}

/** In: camera, body bounds, fitted placement { width, height, x, y, zoom }, mirror and turn.
 * Out: none; updates the camera and caches the unrotated world position in placement.baseX/Y.
 * Why: rotate around the asset centre, not the canvas centre. The negative viewport width
 *   mirrors after the camera transform, so reverse the camera roll for a mirrored model. */
export function orientCamera(camera, bounds, placement, mirror, turn) {
  const { width, height, x, y, zoom } = placement;
  const pivotX = bounds.x + bounds.w / 2, pivotY = bounds.y + bounds.h / 2;
  const dx = -(mirror ? width - x - width / 2 : x - width / 2) * zoom;
  const dy = (y - height / 2) * zoom;
  const cos = turn?.cos ?? 1;
  const sin = (turn?.sin ?? 0) * (mirror ? -1 : 1);
  placement.baseX = pivotX + dx;
  placement.baseY = pivotY + dy;
  camera.viewportWidth = mirror ? -width : width;
  camera.viewportHeight = height;
  camera.zoom = zoom;
  camera.up.set(-sin, cos, 0);
  camera.position.set(pivotX + dx * cos - dy * sin, pivotY + dx * sin + dy * cos, 0);
  camera.update();
}

/** In: stage point, caller's canvas dimensions, fitted placement, cached turn and direction (+1/-1).
 * Out: position rotated clockwise (+1) or back (-1) around the asset centre.
 * Why: hit testing inverts drawing, even when the caller uses a scaled coordinate grid. */
export function rotateStagePoint(x, y, w, h, placement, turn, direction) {
  const sx = w / placement.width, sy = h / placement.height;
  const dx = x / sx - placement.x, dy = y / sy - placement.y;
  const sin = turn.sin * direction;
  return { x: (placement.x + dx * turn.cos - dy * sin) * sx, y: (placement.y + dx * sin + dy * turn.cos) * sy };
}
