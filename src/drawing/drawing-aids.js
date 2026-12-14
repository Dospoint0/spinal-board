/**
 * drawing-aids.js: building polygon shapes from the drawing aids (rectangle,
 * square, ellipse, circle, freehand lasso).
 *
 * INDEX
 *   ELLIPSE_SEGMENTS       default / min / max vertex count for ellipse and circle polygons
 *   LASSO_TOLERANCE_RATIO  default lasso simplify tolerance, as a share of the bounds diagonal
 *   rectPolygon            axis-aligned rectangle as a polygon shape
 *   squarePolygon          axis-aligned square as a polygon shape
 *   ellipsePolygon         axis-aligned ellipse as a polygon shape
 *   circlePolygon          circle as a polygon shape
 *   lassoPolygon           closed, simplified freehand lasso as a polygon shape
 *
 * NOTES
 *   Aids exist only while drawing; what is saved is the polygon they return
 *   (see shapes.js). Every result is a normalised { type: "polygon", points }
 *   shape, or null when the input has no area or non-finite numbers, so callers
 *   can preview it while dragging and commit the same object.
 */

import { normaliseShape } from "./shapes.js";
import { simplifyPath } from "./path-filters.js";
import { shapeBounds } from "./shape-geometry.js";

export const ELLIPSE_SEGMENTS = Object.freeze({ default: 48, min: 8, max: 512 });
export const LASSO_TOLERANCE_RATIO = 0.005;

/** In: x, y: one corner; w, h: signed size (negative extends left / down the axis).
 * Out: polygon shape with 4 corners, starting at the min corner then +x; or null.
 * Why: a rectangle is a drag aid; dragging from any corner gives the same polygon. */
export function rectPolygon(x, y, w, h) {
  if (![x, y, w, h].every(Number.isFinite)) return null;
  const x0 = Math.min(x, x + w), x1 = Math.max(x, x + w);
  const y0 = Math.min(y, y + h), y1 = Math.max(y, y + h);
  return normaliseShape({ type: "polygon", points: [x0, y0, x1, y0, x1, y1, x0, y1] });
}

/** In: x, y: one corner; size: signed side length (negative extends along -x and -y).
 * Out: polygon shape (see rectPolygon); or null.
 * Why: the square aid; a caller constraining a drag per quadrant can pass signed
 *   sides to rectPolygon instead. */
export function squarePolygon(x, y, size) {
  return rectPolygon(x, y, size, size);
}

/** In: cx, cy: centre; rx, ry: radii (sign ignored); segments: vertex count
 *   (rounded, clamped to ELLIPSE_SEGMENTS; default ELLIPSE_SEGMENTS.default).
 * Out: polygon shape with every vertex exactly on the ellipse, starting at angle 0; or null.
 * Why: ellipses are saved as polygons; chords stay inside the curve by at most
 *   max(rx, ry) * (1 - cos(PI / segments)). */
export function ellipsePolygon(cx, cy, rx, ry, segments) {
  if (![cx, cy, rx, ry].every(Number.isFinite)) return null;
  const s = Number.isFinite(segments) ? Math.round(segments) : ELLIPSE_SEGMENTS.default;
  const n = Math.min(ELLIPSE_SEGMENTS.max, Math.max(ELLIPSE_SEGMENTS.min, s));
  const ax = Math.abs(rx), ay = Math.abs(ry);
  const pts = new Array(n * 2), step = (Math.PI * 2) / n;
  for (let i = 0; i < n; i++) {
    pts[i * 2] = cx + ax * Math.cos(i * step);
    pts[i * 2 + 1] = cy + ay * Math.sin(i * step);
  }
  return normaliseShape({ type: "polygon", points: pts });
}

/** In: cx, cy: centre; r: radius (sign ignored); segments: as ellipsePolygon.
 * Out: polygon shape; or null.
 * Why: the circle aid is an ellipse with equal radii. */
export function circlePolygon(cx, cy, r, segments) {
  return ellipsePolygon(cx, cy, r, r, segments);
}

/** In: points: drawn flat [x, y, ...] (a closing copy is fine); tolerance: absolute
 *   simplify tolerance, or undefined/negative/non-finite for LASSO_TOLERANCE_RATIO
 *   x bounds diagonal (0 = drop only points exactly on the path).
 * Out: polygon shape simplified with the closing edge included (the cleaned,
 *   unsimplified outline if simplifying would leave no area); or null.
 * Why: pen strokes carry many near-collinear samples that cost hit-test and
 *   drawing time without changing the area. Input over MAX_VERTICES is
 *   decimated before simplifying (normaliseShape cleans first). */
export function lassoPolygon(points, tolerance) {
  const shape = normaliseShape({ type: "polygon", points });
  if (!shape) return null;
  const pts = shape.points;
  let tol = tolerance;
  if (!Number.isFinite(tol) || tol < 0) {
    const b = shapeBounds(shape);
    tol = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) * LASSO_TOLERANCE_RATIO;
  }
  // Repeat the first vertex at the end so the closing edge is simplified too.
  const loop = simplifyPath([...pts, pts[0], pts[1]], tol);
  return normaliseShape({ type: "polygon", points: loop }) ?? shape;
}
