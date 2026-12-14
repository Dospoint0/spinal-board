/**
 * shape-geometry.js: measuring and moving whole shapes.
 *
 * INDEX
 *   shapeBounds     axis-aligned bounding box of a shape
 *   translateShape  copy of a shape moved by (dx, dy)
 *   scaleShape      copy of a shape scaled about a point
 *   _mapPoints      internal: new flat list with x -> x*sx+tx, y -> y*sy+ty
 *
 * NOTES
 *   All functions take normalised shapes (see shapes.js) and never change
 *   their input. Results keep the shape's type and fields.
 */

/** In: shape (normalised); out: optional object to fill (reused to avoid allocation).
 * Out: { minX, minY, maxX, maxY } of everything the shape covers (stroke: its
 *   points grown by width / 2, exact for the round pen).
 * Why: cheap reject before precise hit tests, selection frames, fitting views. */
export function shapeBounds(shape, out = { minX: 0, minY: 0, maxX: 0, maxY: 0 }) {
  const p = shape.points;
  const pad = shape.type === "stroke" ? shape.width / 2 : 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    if (p[i] < minX) minX = p[i];
    if (p[i] > maxX) maxX = p[i];
    if (p[i + 1] < minY) minY = p[i + 1];
    if (p[i + 1] > maxY) maxY = p[i + 1];
  }
  out.minX = minX - pad; out.minY = minY - pad; out.maxX = maxX + pad; out.maxY = maxY + pad;
  return out;
}

/** In: shape (normalised); dx, dy: finite offsets.
 * Out: new shape of the same type moved by (dx, dy); a stroke keeps its width.
 * Why: dragging a hitbox in the editor; the stored shape stays immutable. */
export function translateShape(shape, dx, dy) {
  return { ...shape, points: _mapPoints(shape.points, 1, 1, dx, dy) };
}

/** In: shape (normalised); sx, sy: finite factors (negative mirrors); ox, oy: fixed point (default 0, 0).
 * Out: new shape of the same type. Stroke width is multiplied by the mean
 *   (|sx| + |sy|) / 2, since a round pen cannot stretch unevenly. A zero factor
 *   gives a flat (or zero-width) shape; run normaliseShape if that matters.
 * Why: resizing a hitbox from a handle keeps the opposite handle (ox, oy) still. */
export function scaleShape(shape, sx, sy, ox = 0, oy = 0) {
  const points = _mapPoints(shape.points, sx, sy, ox - ox * sx, oy - oy * sy);
  if (shape.type === "stroke") return { ...shape, points, width: (shape.width * (Math.abs(sx) + Math.abs(sy))) / 2 };
  return { ...shape, points };
}

/** In: pts: flat [x, y, ...]; sx, sy, tx, ty: per-axis scale then offset.
 * Out: new flat list of the mapped points.
 * Why: translate and scale share one loop over shape vertices. */
function _mapPoints(pts, sx, sy, tx, ty) {
  const out = new Array(pts.length);
  for (let i = 0; i < pts.length; i += 2) {
    out[i] = pts[i] * sx + tx;
    out[i + 1] = pts[i + 1] * sy + ty;
  }
  return out;
}
