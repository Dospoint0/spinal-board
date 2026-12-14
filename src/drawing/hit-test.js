/**
 * hit-test.js: whether a point lies inside a shape, a closed outline, or a
 * thick open path.
 *
 * INDEX
 *   pointInShape    inside test for any normalised shape
 *   pointInPolygon  even-odd ray-casting test on a flat closed outline
 *   pointNearPath   whether a point is within a distance of an open polyline
 *
 * NOTES
 *   The point must be in the shape's own space (use toBoneSpace first for
 *   bone-following hitboxes). No function allocates.
 *   Edges: polygons use the half-open crossing rule, so a point exactly on an
 *   edge may be inside or outside (stable for a given point, not specified per
 *   edge). Strokes count their boundary (distance exactly width / 2) as inside.
 */

/** In: shape (normalised, see shapes.js); x, y: point in the shape's space.
 * Out: true when the point is inside (polygon: even-odd on its vertices; stroke:
 *   within width / 2 of its path, so caps and joins are round); false for unknown types.
 * Why: decides which hitbox a click landed in; runs on clicks only. */
export function pointInShape(shape, x, y) {
  switch (shape?.type) {
    case "polygon":
      return pointInPolygon(shape.points, x, y);
    case "stroke":
      return pointNearPath(shape.points, x, y, shape.width / 2);
    default:
      return false;
  }
}

/** In: pts: flat [x, y, ...] closed outline (implicitly closed; >= 3 vertices
 *   for a true result); x, y: point in the same space.
 * Out: true when a ray from the point crosses the outline an odd number of times.
 * Why: even-odd handles concave and self-crossing outlines and lets callers
 *   hit-test cached outlines (e.g. a polygon mapped by fromBoneSpace) directly. */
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

/** In: pts: flat [x, y, ...] open polyline (1 vertex = a dot); x, y: point in the
 *   same space; radius: largest distance that still counts (inclusive), >= 0.
 * Out: true when the point is within radius of some segment (or of the lone vertex).
 * Why: distance to segments gives a round pen for free: round caps at the ends
 *   and round joins at every bend, with no outline to build. */
export function pointNearPath(pts, x, y, radius) {
  const n = pts.length - (pts.length & 1);
  if (n < 2 || !(radius >= 0)) return false;
  const r2 = radius * radius;
  let ax = pts[0], ay = pts[1];
  if (n === 2) return (x - ax) * (x - ax) + (y - ay) * (y - ay) <= r2;
  for (let i = 2; i < n; i += 2) {
    const bx = pts[i], by = pts[i + 1], dx = bx - ax, dy = by - ay;
    let px = x - ax, py = y - ay;
    const len2 = dx * dx + dy * dy;
    if (len2 > 0) {
      const t = Math.min(1, Math.max(0, (px * dx + py * dy) / len2));
      px -= t * dx;
      py -= t * dy;
    }
    if (px * px + py * py <= r2) return true;
    ax = bx;
    ay = by;
  }
  return false;
}
