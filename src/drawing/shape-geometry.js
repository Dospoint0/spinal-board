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
 *   their input. Results keep the shape's type.
 */

/** In: shape (normalised); out: optional object to fill (reused to avoid allocation).
 * Out: { minX, minY, maxX, maxY } of the shape (ellipse: exact, not of its outline).
 * Why: cheap reject before precise hit tests, selection frames, fitting views. */
export function shapeBounds(shape, out = { minX: 0, minY: 0, maxX: 0, maxY: 0 }) {
  switch (shape.type) {
    case "rect":
      out.minX = shape.x; out.minY = shape.y; out.maxX = shape.x + shape.w; out.maxY = shape.y + shape.h;
      return out;
    case "ellipse":
      out.minX = shape.cx - shape.rx; out.minY = shape.cy - shape.ry;
      out.maxX = shape.cx + shape.rx; out.maxY = shape.cy + shape.ry;
      return out;
    default: {
      const p = shape.points;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let i = 0; i < p.length; i += 2) {
        if (p[i] < minX) minX = p[i];
        if (p[i] > maxX) maxX = p[i];
        if (p[i + 1] < minY) minY = p[i + 1];
        if (p[i + 1] > maxY) maxY = p[i + 1];
      }
      out.minX = minX; out.minY = minY; out.maxX = maxX; out.maxY = maxY;
      return out;
    }
  }
}

/** In: shape (normalised); dx, dy: finite offsets.
 * Out: new shape of the same type moved by (dx, dy).
 * Why: dragging a hitbox in the editor; the stored shape stays immutable. */
export function translateShape(shape, dx, dy) {
  switch (shape.type) {
    case "rect":
      return { ...shape, x: shape.x + dx, y: shape.y + dy };
    case "ellipse":
      return { ...shape, cx: shape.cx + dx, cy: shape.cy + dy };
    default:
      return { ...shape, points: _mapPoints(shape.points, 1, 1, dx, dy) };
  }
}

/** In: shape (normalised); sx, sy: finite factors (negative mirrors); ox, oy: fixed point (default 0, 0).
 * Out: new shape of the same type; rect sizes and ellipse radii stay positive.
 *   A zero factor gives a zero-size shape; run normaliseShape if that matters.
 * Why: resizing a hitbox from a handle keeps the opposite handle (ox, oy) still. */
export function scaleShape(shape, sx, sy, ox = 0, oy = 0) {
  const tx = ox - ox * sx, ty = oy - oy * sy;
  switch (shape.type) {
    case "rect": {
      const x0 = shape.x * sx + tx, y0 = shape.y * sy + ty, w = shape.w * sx, h = shape.h * sy;
      return { ...shape, x: w < 0 ? x0 + w : x0, y: h < 0 ? y0 + h : y0, w: Math.abs(w), h: Math.abs(h) };
    }
    case "ellipse":
      return { ...shape, cx: shape.cx * sx + tx, cy: shape.cy * sy + ty, rx: shape.rx * Math.abs(sx), ry: shape.ry * Math.abs(sy) };
    default:
      return { ...shape, points: _mapPoints(shape.points, sx, sy, tx, ty) };
  }
}

/** In: pts: flat [x, y, ...]; sx, sy, tx, ty: per-axis scale then offset.
 * Out: new flat list of the mapped points.
 * Why: translate and scale share one loop over polygon/freehand vertices. */
function _mapPoints(pts, sx, sy, tx, ty) {
  const out = new Array(pts.length);
  for (let i = 0; i < pts.length; i += 2) {
    out[i] = pts[i] * sx + tx;
    out[i + 1] = pts[i + 1] * sy + ty;
  }
  return out;
}
