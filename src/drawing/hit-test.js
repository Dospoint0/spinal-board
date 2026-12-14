/**
 * hit-test.js: whether a point lies inside a shape or a closed outline.
 *
 * INDEX
 *   pointInShape    inside test for any normalised shape
 *   pointInPolygon  even-odd ray-casting test on a flat closed outline
 *
 * NOTES
 *   The point must be in the shape's own space (use toBoneSpace first for
 *   bone-following hitboxes). Neither function allocates.
 *   Edges: rect and ellipse count their boundary as inside. Polygon/freehand
 *   use the half-open crossing rule, so a point exactly on an edge may be
 *   inside or outside (stable for a given point, not specified per edge).
 */

/** In: shape (normalised, see shapes.js); x, y: point in the shape's space.
 * Out: true when the point is inside (exact for rect/ellipse; polygon and
 *   freehand by even-odd on their stored vertices); false for unknown types.
 * Why: decides which hitbox a click landed in; runs on clicks only. */
export function pointInShape(shape, x, y) {
  switch (shape?.type) {
    case "rect":
      return x >= shape.x && x <= shape.x + shape.w && y >= shape.y && y <= shape.y + shape.h;
    case "ellipse": {
      const u = (x - shape.cx) / shape.rx, v = (y - shape.cy) / shape.ry;
      return u * u + v * v <= 1;
    }
    case "polygon":
    case "freehand":
      return pointInPolygon(shape.points, x, y);
    default:
      return false;
  }
}

/** In: pts: flat [x, y, ...] closed outline (implicitly closed; >= 3 vertices
 *   for a true result); x, y: point in the same space.
 * Out: true when a ray from the point crosses the outline an odd number of times.
 * Why: even-odd handles concave and self-crossing outlines and lets callers
 *   hit-test cached outlines (e.g. from shapeToPolygon) directly. */
export function pointInPolygon(pts, x, y) {
  const n = pts.length - (pts.length & 1);
  if (n < 6) return false;
  let inside = false;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const xi = pts[i], yi = pts[i + 1], xj = pts[j], yj = pts[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
