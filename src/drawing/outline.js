/**
 * outline.js: turning shapes into closed polygon outlines, and simplifying
 * drawn paths.
 *
 * INDEX
 *   ELLIPSE_SEGMENTS           default / min / max vertex count for ellipse outlines
 *   FREEHAND_TOLERANCE_RATIO   default freehand simplify tolerance, as a share of the bounds diagonal
 *   shapeToPolygon             closed flat [x, y, ...] outline of any shape
 *   simplifyPath               Ramer-Douglas-Peucker simplification of an open path
 *   _ellipseOutline            internal: sampled ellipse vertices
 *   _freehandOutline           internal: closed, simplified freehand outline
 *
 * NOTES
 *   Outlines are closed implicitly: the last vertex connects back to the first
 *   and is never repeated. Winding direction is not guaranteed (even-odd
 *   hit-testing does not need it). Outlines are fresh arrays; callers may cache them.
 */

export const ELLIPSE_SEGMENTS = Object.freeze({ default: 48, min: 8, max: 512 });
export const FREEHAND_TOLERANCE_RATIO = 0.005;

/** In: shape (normalised, see shapes.js); options { segments } (ellipse vertex
 *   count, clamped to ELLIPSE_SEGMENTS) and { tolerance } (freehand, absolute units;
 *   default FREEHAND_TOLERANCE_RATIO x bounds diagonal; 0 = drop only points exactly on the path).
 * Out: new flat [x, y, ...] outline (rect: 4 corners); [] for an unknown type.
 * Why: one outline form lets overlays draw, and callers cache, every shape alike. */
export function shapeToPolygon(shape, { segments, tolerance } = {}) {
  switch (shape?.type) {
    case "rect": {
      const { x, y, w, h } = shape;
      return [x, y, x + w, y, x + w, y + h, x, y + h];
    }
    case "ellipse":
      return _ellipseOutline(shape, segments);
    case "polygon":
      return shape.points.slice();
    case "freehand":
      return _freehandOutline(shape.points, tolerance);
    default:
      return [];
  }
}

/** In: ellipse shape; segments: wanted vertex count (anything; rounded and clamped).
 * Out: flat outline with every vertex exactly on the ellipse, starting at angle 0.
 * Why: chords stay inside the ellipse by at most max(rx, ry) * (1 - cos(PI / segments)). */
function _ellipseOutline({ cx, cy, rx, ry }, segments) {
  const s = Number.isFinite(segments) ? Math.round(segments) : ELLIPSE_SEGMENTS.default;
  const n = Math.min(ELLIPSE_SEGMENTS.max, Math.max(ELLIPSE_SEGMENTS.min, s));
  const out = new Array(n * 2), step = (Math.PI * 2) / n;
  for (let i = 0; i < n; i++) {
    out[i * 2] = cx + rx * Math.cos(i * step);
    out[i * 2 + 1] = cy + ry * Math.sin(i * step);
  }
  return out;
}

/** In: pts: freehand vertices (>= 3, closed implicitly); tolerance: absolute or undefined.
 * Out: new closed outline simplified with the closing edge included; the raw
 *   vertices if simplifying would leave fewer than 3.
 * Why: mouse/pen strokes carry many near-collinear samples that cost hit-test
 *   and drawing time without changing the area. */
function _freehandOutline(pts, tolerance) {
  let tol = tolerance;
  if (!Number.isFinite(tol) || tol < 0) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i], y = pts[i + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    tol = Math.hypot(maxX - minX, maxY - minY) * FREEHAND_TOLERANCE_RATIO;
  }
  // Repeat the first vertex at the end so the closing edge is simplified too.
  const loop = simplifyPath([...pts, pts[0], pts[1]], tol);
  loop.length -= 2;
  return loop.length >= 6 ? loop : pts.slice();
}

/** In: points: flat [x, y, ...] open path; tolerance: max distance (same units)
 *   a dropped vertex may lie from the simplified path; non-finite/negative = 0.
 * Out: new flat path; first and last vertex always kept; paths of <= 2 vertices copied.
 * Why: Ramer-Douglas-Peucker keeps a stroke's shape with far fewer vertices.
 *   Iterative (no recursion limit on long strokes); distance is to the segment. */
export function simplifyPath(points, tolerance) {
  const n = points.length >> 1;
  if (n <= 2) return points.slice(0, n * 2);
  const tol = Number.isFinite(tolerance) && tolerance > 0 ? tolerance : 0;
  const tol2 = tol * tol;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [0, n - 1];
  while (stack.length) {
    const last = stack.pop(), first = stack.pop();
    const ax = points[first * 2], ay = points[first * 2 + 1];
    const dx = points[last * 2] - ax, dy = points[last * 2 + 1] - ay;
    const len2 = dx * dx + dy * dy;
    let maxD2 = -1, idx = -1;
    for (let i = first + 1; i < last; i++) {
      let px = points[i * 2] - ax, py = points[i * 2 + 1] - ay;
      if (len2 > 0) {
        const t = Math.min(1, Math.max(0, (px * dx + py * dy) / len2));
        px -= t * dx;
        py -= t * dy;
      }
      const d2 = px * px + py * py;
      if (d2 > maxD2) { maxD2 = d2; idx = i; }
    }
    if (idx >= 0 && maxD2 > tol2) {
      keep[idx] = 1;
      stack.push(first, idx, idx, last);
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i * 2], points[i * 2 + 1]);
  return out;
}
