/** hitbox-gesture.js: turn a stage-space drawing gesture into a saved bone-space shape. */
import { toBoneSpace } from "../drawing/bone-space.js";
import { circlePolygon, ellipsePolygon, lassoPolygon, rectPolygon } from "../drawing/drawing-aids.js";
import { simplifyPath, smoothPath } from "../drawing/path-filters.js";
import { normaliseShape } from "../drawing/shapes.js";

/** In: drawing aid, flat stage-pixel points, local stroke width, stage bone transform and Alt state.
 * Out: normalized bone-local polygon or stroke, or null for a degenerate gesture.
 * Why: a shape should look like the gesture on screen, then follow the chosen bone. */
export function makeHitboxShape({ kind, points, width, transform, smooth }) {
  if (!transform || points.length < 2) return null;
  if (kind === "stroke") {
    const path = smooth ? smoothPath(points, { closed: false }) : points;
    const local = toBoneSpace(simplifyPath(path, 0.5), transform);
    return local ? normaliseShape({ type: "stroke", points: local, width }) : null;
  }
  const outline = screenPolygon(kind, points, smooth);
  const local = outline && toBoneSpace(outline.points, transform);
  return local ? normaliseShape({ type: "polygon", points: local }) : null;
}

/** In: gesture kind, flat points and optional smoothing flag.
 * Out: polygon in stage px (not yet bound to a bone).
 * Why: constraining circles and squares in preview coordinates matches the visible drag. */
function screenPolygon(kind, points, smooth) {
  if (kind === "lasso") return lassoPolygon(smooth ? smoothPath(points, { closed: true }) : points);
  const [x, y] = points;
  const dx = points.at(-2) - x;
  const dy = points.at(-1) - y;
  switch (kind) {
    case "rect": return rectPolygon(x, y, dx, dy);
    case "square": {
      const side = Math.max(Math.abs(dx), Math.abs(dy));
      return rectPolygon(x, y, (Math.sign(dx) || 1) * side, (Math.sign(dy) || 1) * side);
    }
    case "ellipse": return ellipsePolygon(x + dx / 2, y + dy / 2, dx / 2, dy / 2);
    case "circle": {
      const radius = Math.max(Math.abs(dx), Math.abs(dy)) / 2;
      return circlePolygon(x + (Math.sign(dx) || 1) * radius, y + (Math.sign(dy) || 1) * radius, radius);
    }
    default: return null;
  }
}
